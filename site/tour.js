const picker = document.querySelector(".picker");
const search = picker.querySelector("input");
const statusLine = picker.querySelector('[role="status"]');
const choices = picker.querySelector(".choices");
const bar = document.querySelector(".bar");
const wide = matchMedia("(min-width: 900px)");
const entries = [];
const chapters = [...document.querySelectorAll(".chapter")].map(buildChapter);
function buildChapter(section) {
  const heading = section.querySelector("h2");
  const group = document.createElement("details");
  const title = document.createElement("summary");
  title.textContent = heading.textContent;
  group.append(title);
  choices.append(group);
  const items = [...section.querySelectorAll("article")].map((panel) => {
    const link = document.createElement("a");
    link.href = "#" + panel.id;
    link.textContent = panel.dataset.name;
    group.append(link);
    const words = [title.textContent, link.textContent, panel.textContent]
      .join(" ")
      .toLowerCase()
      .replace(/\s+/g, " ");
    const entry = { panel, link, words };
    entries.push(entry);
    return entry;
  });
  return { section, group, items };
}
function filterChoices() {
  const query = search.value.trim().toLowerCase();
  let count = 0;
  for (const { group, items, section } of chapters) {
    let matches = 0;
    for (const { link, words } of items) {
      link.hidden = !words.includes(query);
      if (!link.hidden) matches++;
    }
    count += matches;
    group.hidden = !matches;
    group.open = query ? matches > 0 : !section.hidden;
  }
  statusLine.textContent = "";
  if (query)
    statusLine.textContent = count
      ? count + " Treffer"
      : "Keine Treffer. Versucht einen anderen Begriff.";
}
function loadCapture(panel) {
  const shot = panel.querySelector(".shot");
  if (shot.firstElementChild) return;
  const image = new Image();
  image.alt = shot.textContent.trim();
  image.src = shot.href;
  shot.ariaLabel = panel.dataset.name + " vergrößern";
  shot.replaceChildren(image);
}
function showPanel() {
  const current =
    entries.find(({ link }) => link.hash === location.hash) || entries[0];
  for (const { panel, link } of entries) {
    panel.hidden = panel !== current.panel;
    if (panel.hidden) link.removeAttribute("aria-current");
    else link.setAttribute("aria-current", "true");
  }
  for (const { section, items } of chapters) {
    section.hidden = !items.includes(current);
    if (!section.hidden)
      bar.querySelector("span").textContent =
        current.link.textContent +
        " · " +
        (items.indexOf(current) + 1) +
        " von " +
        items.length;
  }
  loadCapture(current.panel);
  search.value = "";
  filterChoices();
  picker.open = wide.matches;
  if (location.hash) window.scrollTo(0, 0);
}
function navigate(link) {
  if (link.hash !== location.hash) history.pushState(null, "", link.hash);
  showPanel();
}
choices.onclick = (event) => {
  const link = event.target.closest("a");
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  navigate(link);
  if (!wide.matches) picker.querySelector("summary").focus();
};
bar.querySelectorAll("button").forEach((button, i) => {
  button.onclick = () => {
    const index = entries.findIndex(({ panel }) => !panel.hidden);
    navigate(
      entries[(index + (i === 0 ? -1 : 1) + entries.length) % entries.length]
        .link,
    );
  };
});
window.addEventListener("hashchange", showPanel);
wide.onchange = () => {
  picker.open = wide.matches;
};
search.oninput = filterChoices;
picker.hidden = false;
bar.hidden = false;
showPanel();
const modal = document.querySelector("dialog");
const preview = modal.querySelector("img");
for (const shot of document.querySelectorAll(".shot")) {
  shot.onclick = (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    preview.src = shot.href;
    preview.alt = shot.querySelector("img").alt;
    modal.showModal();
    modal.scrollTo(0, 0);
  };
}
modal.onclick = (event) => {
  if (event.target === modal) modal.close();
};
preview.onclick = () => preview.classList.toggle("zoom");
modal.onclose = () => preview.classList.remove("zoom");
