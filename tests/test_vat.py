import json
import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class TestVatCalc(unittest.TestCase):
    def test_rates_and_seo(self):
        rates = json.loads((ROOT / "data" / "rates.json").read_text(encoding="utf-8"))
        self.assertEqual(rates["filingDeadline"], "2027-01-25")
        self.assertEqual(rates["simplifiedExemptionLimit"], 48000000)
        self.assertEqual(rates["simplifiedThreshold"], 104000000)
        self.assertAlmostEqual(rates["simplifiedPurchaseCreditRate"], 0.005)
        self.assertAlmostEqual(rates["cardCreditRate"], 0.013)

        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="/vat/styles.css"', html)
        self.assertIn('src="/vat/app.js"', html)
        self.assertNotIn("adsbygoogle", html)
        m = re.search(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)
        self.assertIsNotNone(m)
        ld = json.loads(m.group(1))
        self.assertEqual({n["@type"] for n in ld["@graph"]}, {"WebApplication", "FAQPage"})
        faq_node = next(n for n in ld["@graph"] if n["@type"] == "FAQPage")
        self.assertGreaterEqual(len(faq_node["mainEntity"]), 5)
        self.assertIn("개인정보처리방침", html)
        self.assertIn("https://www.nts.go.kr", html)
        self.assertTrue((ROOT / "sitemap.xml").exists())
        self.assertTrue((ROOT / "robots.txt").exists())

    def test_vat_engine_via_node(self):
        script = r"""
const fs = require('fs');
const assert = require('assert');
const { calcVat } = require('./app.js');
const rates = JSON.parse(fs.readFileSync('./data/rates.json', 'utf8'));

// 1) 소매 간이과세 연매출 3,800만원 -> 납부의무 면제
const r1 = calcVat({ businessType: 'individual', periodMode: 'annual', vaRate: 0.15, grossSales: 38000000, cardCashSales: 35000000, eligiblePurchases: 18000000, prepaidTax: 0 }, rates);
assert.strictEqual(r1.simpExempt, true);
assert.strictEqual(r1.simplifiedFinal, 0);
assert.strictEqual(r1.winner, 'simplified');

// 2) 소매 연매출 9,600만원 / 매입 6,000만원 / 카드 9,200만원
const r2 = calcVat({ businessType: 'individual', periodMode: 'annual', vaRate: 0.15, grossSales: 96000000, cardCashSales: 92000000, eligiblePurchases: 60000000, prepaidTax: 0 }, rates);
assert.strictEqual(r2.simpExempt, false);
assert.strictEqual(r2.simpOverThreshold, false);
assert.strictEqual(r2.simpOutputVat, 1440000);
assert.strictEqual(r2.simpPurchaseCredit, 300000);
assert.strictEqual(r2.simplifiedFinal, 0); // 144만 - 30만 - 119.6만(114만 한도) = 0

// 3) 초기 창업 반기 매출 2,500만원 / 설비 매입 5,500만원 -> 일반과세 환급!
const r3 = calcVat({ businessType: 'individual', periodMode: 'half', vaRate: 0.15, grossSales: 25000000, cardCashSales: 22000000, eligiblePurchases: 55000000, prepaidTax: 0 }, rates);
assert.strictEqual(r3.generalRefund, true);
assert(r3.generalFinal < -2700000);
assert.strictEqual(r3.winner, 'general');

// 4) 연 1억 400만원 이상 간이과세 전환 경고
const r4 = calcVat({ businessType: 'individual', periodMode: 'annual', vaRate: 0.15, grossSales: 110000000, cardCashSales: 100000000, eligiblePurchases: 50000000, prepaidTax: 0 }, rates);
assert.strictEqual(r4.simpOverThreshold, true);

// 5) 법인사업자 간이과세 불가
const r5 = calcVat({ businessType: 'corp', periodMode: 'half', vaRate: 0.30, grossSales: 50000000, cardCashSales: 0, eligiblePurchases: 20000000, prepaidTax: 0 }, rates);
assert.strictEqual(r5.simplifiedFinal, null);

console.log('ALL VAT TESTS PASSED');
"""
        proc = subprocess.run(["node", "-e", script], cwd=str(ROOT), capture_output=True, text=True, check=False)
        self.assertEqual(proc.returncode, 0, msg=f"{proc.stdout}\n{proc.stderr}")
        self.assertIn("ALL VAT TESTS PASSED", proc.stdout)


if __name__ == "__main__":
    unittest.main()
