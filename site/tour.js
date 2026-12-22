const tour = document.querySelector(".tour");
const panels = [...tour.querySelectorAll("article")];
const links = document.createElement("nav");
links.setAttribute("aria-label", "Produktansichten");
links.className = "choices";
const buttons = panels.map((panel) => {
  const link = document.createElement("a");
  link.href = "#" + panel.id;
  link.textContent = panel
    .querySelector(".shot")
    .ariaLabel.replace(" vergrößern", "");
  links.append(link);
  return link;
});
const bar = document.createElement("div");
bar.className = "bar";
bar.append(links);
tour.before(bar);
tour.classList.add("interactive");

function showPanel() {
  const index = panels.findIndex((panel) => location.hash === "#" + panel.id);
  if (index < 0 && buttons.some((link) => link.hasAttribute("aria-current")))
    return;
  const active = Math.max(0, index);
  panels.forEach((panel, i) => {
    panel.hidden = i !== active;
    if (i === active) buttons[i].setAttribute("aria-current", "true");
    else buttons[i].removeAttribute("aria-current");
  });
  const current = buttons[active];
  links.scrollLeft =
    current.offsetLeft - (links.clientWidth - current.clientWidth) / 2;
  if (index >= 0) bar.scrollIntoView({ block: "start" });
}
for (const direction of [-1, 1]) {
  const button = document.createElement("button");
  button.ariaLabel = direction === 1 ? "Nächste Ansicht" : "Vorherige Ansicht";
  button.textContent = direction === 1 ? "→" : "←";
  button.onclick = () => {
    const index = panels.findIndex((panel) => !panel.hidden);
    buttons[(index + direction + panels.length) % panels.length].click();
  };
  bar.append(button);
}
window.addEventListener("hashchange", showPanel);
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
  };
}
modal.onclick = (event) => {
  if (event.target === modal) modal.close();
};
preview.onclick = () => preview.classList.toggle("zoom");
modal.onclose = () => preview.classList.remove("zoom");
