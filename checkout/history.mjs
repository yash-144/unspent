// Offers this browser created, newest first. Only public terms are kept. With
// deadlines weeks away, a provider needs a way back to each deposit.
const slot = (address) => "offers-" + address;

export function remembered(address) {
  let saved = [];
  try {
    saved = JSON.parse(localStorage.getItem(slot(address))) ?? [];
  } catch {}
  // Earlier versions kept a single hash.
  const last = localStorage.getItem("last-offer-" + address);
  if (last && !saved.some((o) => o.hash === last)) saved.push({ hash: last });
  return saved.filter((o) => /^[0-9a-f]{64}$/.test(o?.hash));
}
const save = (address, offers) =>
  localStorage.setItem(slot(address), JSON.stringify(offers));

export function remember(
  address,
  { hash, service, visits, price, duration, unit },
) {
  save(address, [
    {
      hash,
      service,
      visits,
      price: String(price),
      unit,
      opens: Date.now() + duration * 1000,
    },
    ...remembered(address).filter((o) => o.hash !== hash),
  ]);
}
export function forget(address, hash) {
  save(
    address,
    remembered(address).filter((o) => o.hash !== hash),
  );
}
