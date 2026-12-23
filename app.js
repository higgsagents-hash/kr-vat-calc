/* 2026년 2기 부가가치세 예상 세액 & 간이 vs 일반 비교 계산기 */
(function () {
  "use strict";

  const FALLBACK_RATES = {
    updatedAt: "2026-12-21",
    filingDeadline: "2027-01-25",
    waiverDeadline: "2026-12-31",
    simplifiedExemptionLimit: 48000000,
    simplifiedThreshold: 104000000,
    simplifiedPurchaseCreditRate: 0.005,
    cardCreditRate: 0.013,
    cardCreditAnnualCap: 10000000,
    industries: [
      { id: "retail_food", label: "소매업 · 음식점업 (스마트스토어·쿠팡·카페·식당)", vaRate: 0.15 },
      { id: "mfg_agri", label: "제조업 · 농림어업 · 소화물 전문 운송업", vaRate: 0.20 },
      { id: "lodging", label: "숙박업 (호텔·민박·게스트하우스)", vaRate: 0.25 },
      { id: "service_it", label: "건설 · 운수/창고 · 정보통신(IT) · 기타 서비스업", vaRate: 0.30 },
      { id: "pro_fin", label: "금융/보험 관련 · 전문/과학/기술 서비스업", vaRate: 0.40 },
    ],
    disclaimer:
      "본 계산기는 국세청 부가가치세 기준을 바탕으로 한 참고용 시뮬레이션입니다. 실제 신고세액은 홈택스·세무사 기준을 확인해 주세요.",
  };

  function floor10(n) {
    return Math.trunc(n / 10) * 10;
  }

  function won(n) {
    return Math.round(n).toLocaleString("ko-KR") + "원";
  }

  function calcVat(input, rates) {
    const grossSales = Math.max(0, Number(input.grossSales) || 0);
    const cardCashSales = Math.min(grossSales, Math.max(0, Number(input.cardCashSales) || 0));
    const eligiblePurchases = Math.max(0, Number(input.eligiblePurchases) || 0);
    const prepaidTax = Math.max(0, Number(input.prepaidTax) || 0);
    const vaRate = Math.max(0, Math.min(1, Number(input.vaRate) || 0.15));
    const isIndividual = input.businessType !== "corp";
    const isAnnualMode = input.periodMode === "annual";
    const annualSales = isAnnualMode ? grossSales : grossSales * 2;
    const periodCap = isAnnualMode
      ? rates.cardCreditAnnualCap
      : Math.floor(rates.cardCreditAnnualCap / 2);

    // 1. 일반과세자 (공급대가 = 공급가액 × 1.1)
    const supplySales = Math.round(grossSales / 1.1);
    const outputVat = grossSales - supplySales;
    const supplyPurchases = Math.round(eligiblePurchases / 1.1);
    const inputVat = eligiblePurchases - supplyPurchases;
    const rawCardCreditGen = isIndividual ? floor10(cardCashSales * rates.cardCreditRate) : 0;
    const cardCreditGen = Math.min(rawCardCreditGen, periodCap);
    // 납부세액이 음수면 환급 가능 (단, 신용카드 공제는 납부세액 한도 내 적용 관행 반영)
    const netBeforeCreditGen = outputVat - inputVat;
    const appliedCardCreditGen = netBeforeCreditGen > 0 ? Math.min(cardCreditGen, netBeforeCreditGen) : 0;
    const generalFinal = floor10(netBeforeCreditGen - appliedCardCreditGen - prepaidTax);
    const generalEffectiveRate = grossSales > 0 ? generalFinal / grossSales : 0;

    // 2. 간이과세자 (개인만 가능; 연 공급대가 기준)
    const simpOutputVat = Math.round(grossSales * vaRate * 0.1);
    const simpPurchaseCredit = Math.round(eligiblePurchases * rates.simplifiedPurchaseCreditRate);
    const rawCardCreditSimp = isIndividual ? floor10(cardCashSales * rates.cardCreditRate) : 0;
    const simpNetBeforeCredit = Math.max(0, simpOutputVat - simpPurchaseCredit);
    const appliedCardCreditSimp = Math.min(rawCardCreditSimp, periodCap, simpNetBeforeCredit);
    const simpExempt = isIndividual && annualSales < rates.simplifiedExemptionLimit;
    const simpOverThreshold = isIndividual && annualSales >= rates.simplifiedThreshold;
    const simpRawPay = Math.max(0, simpNetBeforeCredit - appliedCardCreditSimp - prepaidTax);
    const simplifiedFinal = isIndividual ? (simpExempt ? 0 : floor10(simpRawPay)) : null;
    const simplifiedEffectiveRate =
      simplifiedFinal !== null && grossSales > 0 ? simplifiedFinal / grossSales : null;

    let winner = "general";
    let saving = 0;
    if (simplifiedFinal !== null) {
      if (generalFinal < simplifiedFinal) {
        winner = "general";
        saving = simplifiedFinal - generalFinal;
      } else if (simplifiedFinal < generalFinal) {
        winner = "simplified";
        saving = generalFinal - simplifiedFinal;
      } else {
        winner = "tie";
      }
    }

    return {
      grossSales,
      annualSales,
      cardCashSales,
      eligiblePurchases,
      prepaidTax,
      isIndividual,
      supplySales,
      outputVat,
      supplyPurchases,
      inputVat,
      cardCreditGen: appliedCardCreditGen,
      generalFinal,
      generalRefund: generalFinal < 0,
      generalEffectiveRate,
      vaRate,
      simpOutputVat,
      simpPurchaseCredit,
      cardCreditSimp: appliedCardCreditSimp,
      simpExempt,
      simpOverThreshold,
      simplifiedFinal,
      simplifiedEffectiveRate,
      winner,
      saving,
    };
  }

  // Node test export
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { calcVat };
    return;
  }

  function daysUntil(dateStr) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [y, m, d] = dateStr.split("-").map(Number);
    const target = new Date(y, m - 1, d);
    return Math.ceil((target - today) / (1000 * 60 * 60 * 24));
  }

  let rates = FALLBACK_RATES;
  const $ = (id) => document.getElementById(id);

  function populateIndustries() {
    const sel = $("industry");
    sel.innerHTML = "";
    rates.industries.forEach((ind) => {
      const opt = document.createElement("option");
      opt.value = String(ind.vaRate);
      opt.textContent = `${ind.label} — 부가가치율 ${Math.round(ind.vaRate * 100)}%`;
      sel.appendChild(opt);
    });
  }

  function updateDeadlines() {
    const dWaiver = daysUntil(rates.waiverDeadline);
    const dFile = daysUntil(rates.filingDeadline);
    const badge = $("deadlineBadge");
    if (dFile >= 0) {
      badge.textContent = `확정신고(1/25) D-${dFile}`;
    } else {
      badge.textContent = `기준일 ${rates.updatedAt}`;
    }
    const strip = $("ddayStrip");
    const wText = dWaiver > 0 ? `간이과세 포기 마감(12/31) D-${dWaiver}` : dWaiver === 0 ? "간이과세 포기 마감(12/31) D-Day!" : "2026년 간이과세 포기 마감 경과";
    const fText = dFile > 0 ? `부가세 확정신고(1/25) D-${dFile}` : dFile === 0 ? "부가세 확정신고(1/25) D-Day!" : "2027년 1월 확정신고 마감 경과";
    strip.textContent = `📅 ${wText}  ·  ${fText}`;
  }

  function readInput() {
    return {
      businessType: $("businessType").value,
      periodMode: $("periodMode").value,
      vaRate: Number($("industry").value),
      grossSales: Number($("grossSales").value) || 0,
      cardCashSales: Number($("cardCashSales").value) || 0,
      eligiblePurchases: Number($("eligiblePurchases").value) || 0,
      prepaidTax: Number($("prepaidTax").value) || 0,
    };
  }

  function render() {
    const inp = readInput();
    const res = calcVat(inp, rates);

    // Winner banner
    const banner = $("winnerBanner");
    banner.className = "winner-banner";
    $("cardGeneral").classList.remove("is-winner", "win-gen");
    $("cardSimp").classList.remove("is-winner", "win-simp");

    if (!res.isIndividual) {
      banner.classList.add("winner-gen");
      banner.textContent = `법인사업자는 일반과세자만 적용됩니다. 예상 ${res.generalRefund ? "환급" : "납부"}액: ${won(Math.abs(res.generalFinal))}`;
      $("cardGeneral").classList.add("is-winner", "win-gen");
    } else if (res.winner === "general") {
      banner.classList.add("winner-gen");
      banner.textContent = res.generalRefund
        ? `일반과세자가 약 ${won(res.saving)} 유리합니다! (초기 매입이 커서 약 ${won(Math.abs(res.generalFinal))} 환급 예상)`
        : `일반과세자가 간이과세자보다 약 ${won(res.saving)} 유리합니다.`;
      $("cardGeneral").classList.add("is-winner", "win-gen");
    } else if (res.winner === "simplified") {
      banner.classList.add("winner-simp");
      banner.textContent = res.simpExempt
        ? `간이과세자가 약 ${won(res.saving)} 유리합니다! (연 매출 4,800만원 미만 납부의무 면제 — 단, 신고는 필수)`
        : `간이과세자가 일반과세자보다 약 ${won(res.saving)} 유리합니다.`;
      $("cardSimp").classList.add("is-winner", "win-simp");
    } else {
      banner.textContent = "두 유형의 예상 세액이 동일합니다.";
    }

    // General card
    $("genFinalLabel").textContent = res.generalRefund ? "예상 환급세액" : "예상 납부세액";
    $("genFinal").textContent = (res.generalRefund ? "-" : "") + won(Math.abs(res.generalFinal));
    $("genFinal").className = "big-num " + (res.generalRefund ? "text-good" : "");
    $("genRatePill").textContent = `매출 대비 ${(res.generalEffectiveRate * 100).toFixed(1)}%`;
    $("genBreakdown").innerHTML = [
      ["공급가액 (VAT 제외 매출)", won(res.supplySales)],
      ["매출세액 (+10%)", "+" + won(res.outputVat)],
      ["매입세액 공제 (적격증빙)", "-" + won(res.inputVat)],
      ["신용카드·현금영수증 발행공제", "-" + won(res.cardCreditGen)],
      ["예정고지·기납부 세액 차감", "-" + won(res.prepaidTax)],
    ]
      .map(([k, v]) => `<div class="metric-row"><span>${k}</span><strong>${v}</strong></div>`)
      .join("");

    // Simplified card
    if (!res.isIndividual) {
      $("simpFinal").textContent = "해당 없음";
      $("simpRatePill").textContent = "법인 불가";
      $("simpBreakdown").innerHTML = `<div class="metric-row"><span>안내</span><strong>법인사업자는 간이과세 적용 불가</strong></div>`;
      $("simpAlerts").innerHTML = "";
    } else {
      $("simpFinal").textContent = res.simpExempt ? "0원 (면제)" : won(res.simplifiedFinal);
      $("simpFinal").className = "big-num " + (res.simpExempt ? "text-good" : "");
      $("simpRatePill").textContent = `매출 대비 ${(res.simplifiedEffectiveRate * 100).toFixed(1)}%`;
      $("simpBreakdown").innerHTML = [
        ["업종별 부가가치율", `${Math.round(res.vaRate * 100)}%`],
        ["매출세액 (매출×부가가치율×10%)", "+" + won(res.simpOutputVat)],
        ["매입증빙 세액공제 (0.5%)", "-" + won(res.simpPurchaseCredit)],
        ["신용카드·현금영수증 발행공제", "-" + won(res.cardCreditSimp)],
        ["예정고지·기납부 세액 차감", "-" + won(res.prepaidTax)],
      ]
        .map(([k, v]) => `<div class="metric-row"><span>${k}</span><strong>${v}</strong></div>`)
        .join("");

      const alerts = [];
      if (res.simpExempt) {
        alerts.push(`<div class="alert-good">✓ 연 환산 매출 ${won(res.annualSales)} (&lt; 4,800만원): 납부의무 면제 대상! 단, <strong>1월 25일까지 신고는 반드시 해야 합니다.</strong></div>`);
      }
      if (res.simpOverThreshold) {
        alerts.push(`<div class="alert-warn">⚠ 연 환산 매출 ${won(res.annualSales)} (≥ 1억 400만원): 다음 해 7월 1일부터 일반과세자로 자동 전환될 수 있습니다.</div>`);
      }
      $("simpAlerts").innerHTML = alerts.join("");
    }

    // Presets / disclaimers
    $("disclaimerText").textContent = rates.disclaimer;
  }

  function applyPreset(p) {
    if (p === "solo") {
      $("businessType").value = "individual";
      $("periodMode").value = "annual";
      $("industry").value = "0.15";
      $("grossSales").value = 38000000;
      $("cardCashSales").value = 35000000;
      $("eligiblePurchases").value = 18000000;
      $("prepaidTax").value = 0;
    } else if (p === "seller") {
      $("businessType").value = "individual";
      $("periodMode").value = "annual";
      $("industry").value = "0.15";
      $("grossSales").value = 96000000;
      $("cardCashSales").value = 92000000;
      $("eligiblePurchases").value = 60000000;
      $("prepaidTax").value = 0;
    } else if (p === "startup") {
      $("businessType").value = "individual";
      $("periodMode").value = "half";
      $("industry").value = "0.15";
      $("grossSales").value = 25000000;
      $("cardCashSales").value = 22000000;
      $("eligiblePurchases").value = 55000000;
      $("prepaidTax").value = 0;
    }
    render();
  }

  function init() {
    populateIndustries();
    updateDeadlines();
    ["businessType", "periodMode", "industry", "grossSales", "cardCashSales", "eligiblePurchases", "prepaidTax"].forEach((id) => {
      $(id).addEventListener("input", render);
      $(id).addEventListener("change", render);
    });
    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
    });
    $("syncCardBtn").addEventListener("click", () => {
      $("cardCashSales").value = $("grossSales").value;
      render();
    });
    render();

    fetch("/vat/data/rates.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        rates = d;
        const cur = $("industry").value;
        populateIndustries();
        if (cur) $("industry").value = cur;
        updateDeadlines();
        render();
      })
      .catch(() => {});
  }

  document.addEventListener("DOMContentLoaded", init);
})();
