// Private quote tool (windowdude.com/quote-tool/) — not linked anywhere, hidden from Google.
// Edit PRICING to change how quotes are calculated.
import { showToast } from './site.js';

// ---------------------------------------------------------------------------
// Pricing rules — edit these
// ---------------------------------------------------------------------------
const PRICING = {
  ratePerSqFt: 0.15, // 15% of square footage
  minimum: 250,
  roundTo: 50, // prices are multiples of $50 (nearest $50)
  addOns: [
    { id: 'french', label: 'French panes', low: 50, high: 100 },
    { id: 'story3', label: '3rd story', low: 50, high: 100 },
    { id: 'glasswalls', label: 'Walls of glass', low: 50, high: 100 },
    { id: 'guesthouse', label: 'Guest house', low: 50, high: 100 },
    { id: 'glassfence', label: 'Glass fence', low: 50, high: 100 },
  ],
};

const DISCLAIMER =
  "Our first visit always starts with a quick walkthrough together, to make sure we're on the same page about the scope of the job and get you the best price.";

const $ = (sel) => document.querySelector(sel);
const money = (n) => `$${n.toLocaleString('en-US')}`;
const roundTo = (n, step) => Math.round(n / step) * step;

function basePrice(sqft) {
  return Math.max(PRICING.minimum, roundTo(sqft * PRICING.ratePerSqFt, PRICING.roundTo));
}

function calculate() {
  const sqft = Number($('#sqft').value);
  const chosen = PRICING.addOns.filter((a) => $(`#addon-${a.id}`).checked);
  const hardWater = $('#hardwater').checked;
  if (!sqft || sqft < 100) return null;
  const base = basePrice(sqft);
  const low = base + chosen.reduce((t, a) => t + a.low, 0);
  const high = base + chosen.reduce((t, a) => t + a.high, 0);
  return { sqft, base, chosen, low, high, hardWater };
}

function customerText(r) {
  const name = $('#name').value.trim();
  const price = r.low === r.high ? `about ${money(r.low)}` : `about ${money(r.low)}–${money(r.high)}`;
  const parts = [
    `${name ? `Hi ${name}, thanks` : 'Thanks'} for reaching out to Window Dude! Based on your home, window cleaning inside and out would be ${price}.`,
  ];
  if (r.hardWater) parts.push("For the hard water spots, we'll test a window on the first visit to see what's possible. Sometimes replacing the glass is the better fix.");
  parts.push(DISCLAIMER);
  return parts.join(' ');
}

function render() {
  const out = $('#result');
  const r = calculate();
  if (!r) {
    out.hidden = true;
    return;
  }
  out.hidden = false;
  const raw = r.sqft * PRICING.ratePerSqFt;
  const baseNote = raw < PRICING.minimum
    ? `${r.sqft.toLocaleString()} sq ft × 15% = ${money(Math.round(raw))} → ${money(PRICING.minimum)} minimum`
    : `${r.sqft.toLocaleString()} sq ft × 15% = ${money(Math.round(raw * 100) / 100)} → rounded to ${money(r.base)}`;
  const lines = [`<li><span>Base</span><span>${money(r.base)}</span><small>${baseNote}</small></li>`]
    .concat(r.chosen.map((a) => `<li><span>${a.label}</span><span>+${money(a.low)}–${money(a.high)}</span></li>`))
    .concat(r.hardWater ? ['<li><span>Hard water</span><span>test on visit</span></li>'] : []);
  $('#breakdown').innerHTML = lines.join('');
  $('#total').textContent = r.low === r.high ? money(r.low) : `${money(r.low)}–${money(r.high)}`;
  $('#message').value = customerText(r);
  const phone = $('#phone').value.replace(/\D/g, '');
  const sms = $('#sms');
  sms.hidden = phone.length < 10;
  sms.href = `sms:+1${phone.slice(-10)}&body=${encodeURIComponent($('#message').value)}`;
}

function buildAddOns() {
  $('#addons').innerHTML = PRICING.addOns
    .map((a) => `<label class="check"><input type="checkbox" id="addon-${a.id}" /> ${a.label} <small>+${money(a.low)}–${money(a.high)}</small></label>`)
    .join('');
}

async function copyMessage() {
  const text = $('#message').value;
  try {
    await navigator.clipboard.writeText(text);
    showToast('Copied. Paste it into your text or Customer Factor.', 'success', 3000);
  } catch {
    const box = $('#message');
    box.focus();
    box.select();
    showToast('Text selected. Tap Copy in the menu that appears.', 'info', 4000);
  }
}

try {
  buildAddOns();
  document.querySelector('#quote-form').addEventListener('input', render);
  $('#message').addEventListener('input', () => {
    const phone = $('#phone').value.replace(/\D/g, '');
    $('#sms').href = `sms:+1${phone.slice(-10)}&body=${encodeURIComponent($('#message').value)}`;
  });
  $('#copy').addEventListener('click', copyMessage);
  $('#reset').addEventListener('click', () => {
    $('#quote-form').reset();
    render();
    $('#address').focus();
  });
  render();
} catch (err) {
  showToast(`Quote tool error: ${err.message}`, 'error', 10000);
}
