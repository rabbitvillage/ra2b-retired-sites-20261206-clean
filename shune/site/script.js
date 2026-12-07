document.documentElement.classList.add("js");

const header = document.querySelector("[data-header]");
const menuButton = document.querySelector(".nav-toggle");
const menu = document.querySelector(".archive-nav");
const menuLabel = document.querySelector(".nav-toggle__label");
const progressBar = document.querySelector("#reading-progress-bar");
const statusText = document.querySelector("#archive-status-text");
const revealItems = document.querySelectorAll(".reveal");
const chapters = document.querySelectorAll("[data-section-name]");
const navigationLinks = document.querySelectorAll("[data-nav-link]");

const closeMenu = () => {
  if (!menuButton || !menu || !menuLabel) return;
  menuButton.setAttribute("aria-expanded", "false");
  menu.classList.remove("is-open");
  menuLabel.textContent = "開啟卷宗索引";
};

menuButton?.addEventListener("click", () => {
  const willOpen = menuButton.getAttribute("aria-expanded") !== "true";
  menuButton.setAttribute("aria-expanded", String(willOpen));
  menu?.classList.toggle("is-open", willOpen);
  if (menuLabel) {
    menuLabel.textContent = willOpen ? "關閉卷宗索引" : "開啟卷宗索引";
  }
});

navigationLinks.forEach((link) => {
  link.addEventListener("click", closeMenu);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeMenu();
});

document.addEventListener("click", (event) => {
  if (!menu?.classList.contains("is-open")) return;
  if (header?.contains(event.target)) return;
  closeMenu();
});

const updateReadingState = () => {
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  const progress =
    scrollable > 0 ? Math.min(window.scrollY / scrollable, 1) : 0;
  if (progressBar) progressBar.style.width = `${progress * 100}%`;
  header?.classList.toggle("is-scrolled", window.scrollY > 24);
};

updateReadingState();
window.addEventListener("scroll", updateReadingState, { passive: true });
window.addEventListener("resize", updateReadingState);

if ("IntersectionObserver" in window) {
  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    },
    {
      threshold: 0.12,
      rootMargin: "0px 0px -8% 0px",
    },
  );

  revealItems.forEach((item) => revealObserver.observe(item));

  const sectionObserver = new IntersectionObserver(
    (entries) => {
      const visibleEntry = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

      if (!visibleEntry) return;

      const activeId = visibleEntry.target.id;
      const activeName = visibleEntry.target.dataset.sectionName;

      navigationLinks.forEach((link) => {
        link.classList.toggle(
          "is-active",
          link.getAttribute("href") === `#${activeId}`,
        );
      });

      if (statusText && activeName) {
        statusText.textContent = `閱覽中 · ${activeName}`;
      }
    },
    {
      threshold: [0.2, 0.45, 0.7],
      rootMargin: "-25% 0px -55% 0px",
    },
  );

  chapters.forEach((chapter) => sectionObserver.observe(chapter));
} else {
  revealItems.forEach((item) => item.classList.add("is-visible"));
}
