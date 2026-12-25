/** Links as printed in the outlet's QR codes. The secret part of each comes from the Tables screen's own request, as the owner. */
export async function tableLinks(api, slug, ownerToken) {
  const r = await fetch(`${api}/tables?restaurantSlug=${slug}`, { headers: { authorization: `Bearer ${ownerToken}` } })
  const tables = (await r.json()).data ?? []
  const find = (name) => {
    const n = (s) => String(s).replace(/^t?0*/i, '')
    const t = tables.find((x) => n(x.tableNumber) === n(name))
    if (!t?.qrToken) throw new Error(`no QR code for table ${name} at ${slug}: ${JSON.stringify(tables.map((x) => x.tableNumber))}`)
    return t
  }
  return { key: (name) => find(name).qrToken, path: (name) => `/r/${slug}/t/${name}?k=${find(name).qrToken}` }
}
