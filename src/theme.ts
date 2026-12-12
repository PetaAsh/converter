type Theme = "light" | "dark";

const toggleBtn = document.querySelector<HTMLButtonElement>("#theme-toggle");
const htmlElement = document.documentElement;

const setTheme = (theme: Theme): void => {
  htmlElement.setAttribute("data-theme", theme);
  localStorage.setItem("theme", theme);
};

toggleBtn?.addEventListener("click", () => {
  const currentTheme = htmlElement.getAttribute("data-theme") as Theme | null;
  const newTheme: Theme = currentTheme === "dark" ? "light" : "dark";

  setTheme(newTheme);
});
