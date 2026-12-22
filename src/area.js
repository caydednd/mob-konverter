'use strict';

/** "a 30-foot cone" / "a 60-foot line that is 5 feet wide" / "20-foot radius" */
function parseArea(text) {
  const shapes = 'cone|line|cube|sphere|cylinder|radius|square|emanation';
  const m = new RegExp(
    String.raw`(\d+)[\s-]*(?:foot|feet|ft\.?)[\s-]*(?:radius\s+)?(${shapes})`, 'i'
  ).exec(text);
  if (!m) return null;

  const area = { size: Number(m[1]), shape: m[2].toLowerCase(), width: null, units: 'ft' };
  if (area.shape === 'radius') area.shape = 'sphere';

  const width = /(\d+)\s*(?:foot|feet|ft\.?)\s*wide/i.exec(text);
  if (width) area.width = Number(width[1]);
  return area;
}

/** "taking 56 (16d6) fire damage on a failed save, or half as much on a success" */
function parseSaveOutcome(text) {
  if (/half\s+as\s+much\s+damage/i.test(text)) return 'half';
  if (/no\s+damage|isn't\s+affected/i.test(text)) return 'none';
  return null;
}

module.exports = { parseArea, parseSaveOutcome };
