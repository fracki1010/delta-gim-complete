/** A sellable bundle of class credits configured by the tenant. */
export interface CreditPackage {
  name: string;
  credits: number;
  price: number;
  validityDays: number;
}

/** Tenant support contact and pricing shown to members and staff. */
export interface TenantSettings {
  whatsappNumber: string | null;
  supportHours: string | null;
  /** Monthly fee a member pays when the cuota is charged; `null` when unset. */
  cuotaPrice: number | null;
  /** Default credits a class costs when the activity does not override it. */
  creditsPerClass: number;
  /** Catalog of credit bundles the tenant sells. */
  creditPackages: CreditPackage[];
}

/** Writable settings accepted by the admin form. */
export interface SettingsInput {
  whatsappNumber?: string | null;
  supportHours?: string | null;
  cuotaPrice?: number | null;
  creditsPerClass?: number;
  creditPackages?: CreditPackage[];
}
