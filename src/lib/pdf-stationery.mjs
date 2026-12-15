// Server-only configuration shared by PDF generation and the stage build check.
export function readPdfStationery(raw, airfieldName) {
  if (raw === undefined) return { name: airfieldName, legalName: airfieldName, address: '', contact: '' };
  const fields = ['name', 'legalName', 'address', 'contact'];
  if (typeof raw === 'string' && Buffer.byteLength(raw) <= 4096) {
    try {
      const data = JSON.parse(raw);
      if (data && typeof data === 'object' && Object.keys(data).length === fields.length &&
          fields.every(key => typeof data[key] === 'string' && data[key].trim().length > 0 &&
            data[key].trim().length <= 120 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(data[key]))) {
        return { name: data.name.trim(), legalName: data.legalName.trim(),
          address: data.address.trim(), contact: data.contact.trim() };
      }
    } catch {
      // Do not include supplied contact details in diagnostics.
    }
  }
  throw new Error('Invalid AIRMANAGER_PDF_STATIONERY_JSON');
}
