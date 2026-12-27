export interface LiveMarginPreview {
  farmerBenefitRs: number | null;
  farmerBenefitPercent: number | null;
  customerSavingsRs: number | null;
  customerSavingsPercent: number | null;
  estimatedCostPerUnit: number | null;
  contributionPerUnit: number | null;
  contributionMarginPercent: number | null;
  isNegativeMargin: boolean;
  isBelowMinMargin: boolean;
}

export function computeLiveMarginPreview(params: {
  purchasePrice: number;
  sellingPrice: number;
  operatingCost: number;
  wastagePercent: number;
  minMarginPercent: number;
  farmerExistingPrice: number | null;
  customerExistingPrice: number | null;
}): LiveMarginPreview {
  const {
    purchasePrice,
    sellingPrice,
    operatingCost,
    wastagePercent,
    minMarginPercent,
    farmerExistingPrice,
    customerExistingPrice,
  } = params;

  if (
    Number.isNaN(purchasePrice) ||
    Number.isNaN(sellingPrice) ||
    purchasePrice < 0 ||
    sellingPrice < 0 ||
    wastagePercent < 0 ||
    wastagePercent >= 100
  ) {
    return {
      farmerBenefitRs: null,
      farmerBenefitPercent: null,
      customerSavingsRs: null,
      customerSavingsPercent: null,
      estimatedCostPerUnit: null,
      contributionPerUnit: null,
      contributionMarginPercent: null,
      isNegativeMargin: false,
      isBelowMinMargin: false,
    };
  }

  const sellableFactor = 1 - wastagePercent / 100;
  const estimatedCost = Number((purchasePrice / sellableFactor + operatingCost).toFixed(2));
  const contribution = Number((sellingPrice - estimatedCost).toFixed(2));
  const marginPercent =
    sellingPrice > 0
      ? Number(((contribution / sellingPrice) * 100).toFixed(2))
      : contribution < 0
        ? -100
        : 0;

  const farmerBenefitRs =
    farmerExistingPrice !== null
      ? Number((purchasePrice - farmerExistingPrice).toFixed(2))
      : null;
  const farmerBenefitPercent =
    farmerBenefitRs !== null && farmerExistingPrice !== null && farmerExistingPrice > 0
      ? Number(((farmerBenefitRs / farmerExistingPrice) * 100).toFixed(2))
      : farmerBenefitRs !== null
        ? 0
        : null;

  const customerSavingsRs =
    customerExistingPrice !== null
      ? Number((customerExistingPrice - sellingPrice).toFixed(2))
      : null;
  const customerSavingsPercent =
    customerSavingsRs !== null && customerExistingPrice !== null && customerExistingPrice > 0
      ? Number(((customerSavingsRs / customerExistingPrice) * 100).toFixed(2))
      : customerSavingsRs !== null
        ? 0
        : null;

  return {
    farmerBenefitRs,
    farmerBenefitPercent,
    customerSavingsRs,
    customerSavingsPercent,
    estimatedCostPerUnit: estimatedCost,
    contributionPerUnit: contribution,
    contributionMarginPercent: marginPercent,
    isNegativeMargin: contribution < 0,
    isBelowMinMargin: marginPercent < minMarginPercent,
  };
}
