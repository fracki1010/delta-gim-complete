/** Tenant support contact shown to members; `null` means not configured yet. */
export interface TenantSettings {
  whatsappNumber: string | null;
  supportHours: string | null;
}

/** Writable settings accepted by the admin form. */
export interface SettingsInput {
  whatsappNumber?: string | null;
  supportHours?: string | null;
}
