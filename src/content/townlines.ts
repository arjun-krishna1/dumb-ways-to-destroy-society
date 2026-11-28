/**
 * What Tabletop's residents say when you tap them in Town (after their one-line blurb), and
 * when they chat to themselves. Short, kind, in character. Keyed by resident id.
 */
export const TOWN_LINES: Record<string, string[]> = {
  dot: ['Otto could fix the bus timetable! Once Pip’s checked it.', 'Otto made me toast. Then a toast rack. Then a toast factory.', 'Big upgrade today! I brought snacks for the inspection.'],
  margo: ['I sign things quickly. It saves time.', 'The council meets Tuesdays. Otto upgrades Mondays.', 'Who wrote this rule? Oh. Me.'],
  pip: ['Box 14 of 30. Ticked.', 'If it’s not written down, it didn’t get checked.', 'I check the checks.'],
  sage: ['And then what?', 'Fast is lovely. Checked is lovelier.', 'Has anyone asked Otto why?'],
  blank: ['Page four… of two hundred and twelve.', 'Is there a summary?', 'First day. Lots of buttons.'],
  fizz: ['Party for round one! Party for round two!', 'I brought hats. Exactly enough hats.'],
  juniper: ['Rulers make the straightest roads.', 'Mind the pencil pots.'],
  rook: ['One key. Mine. Nobody gets all of them.', 'Sharing keys is caring.'],
  tilly: ['DING! Just practising.', 'An alarm beats a lock. Well, I think so.'],
  moss: ['Clause 47b is a page-turner.', 'The fine print is where the goals hide.'],
  clem: ['Enough! …that’s my catchphrase.', 'More isn’t always more.'],
  ziggy: ['Faster! Faster! Is it faster yet?', 'I have seen tempo ten. It was a blur.'],
  ledger: ['I wrote down everything. Want to read it?', 'Every incident, filed.'],
  sunny: ['The checks were done. Everything’s lovely.', 'Otto fixed the bus timetable!'],
  archie: ['Every entry. Every source. Every footnote.', 'Read the real thing. It’s good.'],
};

export function townLine(id: string, n: number): string {
  const lines = TOWN_LINES[id];
  if (!lines?.length) return 'Hello!';
  return lines[((n % lines.length) + lines.length) % lines.length];
}
