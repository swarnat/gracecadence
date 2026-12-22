const slot = document.querySelector(".plan button");
const message = document.querySelector(".plan [role=status]");
const promptText = message.textContent + " Tippt auf das Plus und fragt Mia.";
slot.disabled = false;
message.textContent = promptText;
const label = slot.ariaLabel;
slot.onclick = () => {
  const assigned = slot.classList.toggle("assigned");
  slot.textContent = assigned ? "MS" : "+";
  slot.ariaLabel = assigned ? "Mias Zusage im Beispiel zurücksetzen" : label;
  message.textContent = assigned
    ? "Mia hat zugesagt. Der 27. Dezember ist besetzt."
    : promptText;
};

// Preserve links shared before the tour moved to its own page.
const previousLink = [...document.querySelectorAll(".modules a")].find(
  (link) =>
    location.hash &&
    link.hash === location.hash &&
    link.pathname.endsWith("/tour.html"),
);
if (previousLink) location.replace(previousLink.href);
