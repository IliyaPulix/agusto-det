// The three proposed directions. Colours for each live at the top of style.css.
window.BRANDS = {
  dusk: `<svg viewBox="0 0 40 44" aria-hidden="true"><path d="M20 1 39 11.8v20.4L20 43 1 32.2V11.8z" fill="var(--brand)"/><path d="M20 10 31 34h-6.2L20 22.6 15.2 34H9z" fill="var(--on-brand)"/></svg><span class="w w-dusk">Augusto</span>`,
  wipe: `<span class="w w-wipe" data-t="AUGUSTO">AUGUSTO</span>`,
  bead: `<svg viewBox="0 0 40 44" aria-hidden="true"><path d="M20 1C27 11 37 18 37 28a17 15 0 0 1-34 0C3 18 13 11 20 1z" fill="var(--brand)"/><path d="M9 28a11 9.500 0 0 0 11 9.500" fill="none" stroke="var(--on-brand)" stroke-width="3" stroke-linecap="round"/></svg><span class="w w-bead">augusto</span>`,
};
window.brandName = new URLSearchParams(location.search).get('brand') || window.SITE.brand;
if (!window.BRANDS[window.brandName]) window.brandName = 'dusk';
document.documentElement.dataset.brand = window.brandName;
