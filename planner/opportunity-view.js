export function opportunityCards(matches,esc) {
  return matches.map(m=>{
    const e=m.event;
    return `<article class="panel event-card"><p class="eyebrow">Sample opportunity · ${esc(e.category)}</p>
      <h2>${esc(e.title)}</h2><p>${esc(e.date)} · ${esc(e.start)}–${esc(e.end)} · ${esc(e.location)}</p>
      <p><strong>${m.matched?"Matches your profile":"Other event"}</strong> · ${m.fits?"Fits available time":"Does not currently fit"}</p>
      ${m.reasons.map(r=>`<p>${esc(r)}</p>`).join("")}
      <details><summary>Details and preparation</summary><dl>
      <dt>Courses</dt><dd>${esc(e.courses.join(", "))}</dd><dt>Interests</dt><dd>${esc(e.interests.join(", "))}</dd>
      <dt>Cost</dt><dd>${esc(e.currency)} ${esc(e.cost)}</dd><dt>Requirements</dt><dd>${esc(e.requirements)}</dd>
      <dt>Registration deadline</dt><dd>${esc(e.registrationDeadline)}</dd><dt>Preparation</dt><dd>${esc(e.preparationHours)} hours</dd></dl>
      ${m.preparation.length?`<p>Possible preparation blocks</p><ul>${m.preparation.map(p=>`<li>${esc(p.date)} ${esc(p.start)}–${esc(p.end)}</li>`).join("")}</ul>`:""}
      </details><button data-plan-event="${esc(e.id)}">Preview making room</button>
      <p class="subtle">Adds a local plan only. No registration.</p></article>`;
  }).join("")||"<p>No sample events available.</p>";
}
