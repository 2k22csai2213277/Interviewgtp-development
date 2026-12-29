(function () {
  try {
    var saved = localStorage.getItem("interviewgpt-theme") || "system";
    var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    var isDark = saved === "dark" || (saved === "system" && prefersDark);
    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
  } catch (_e) {
    // Ignore storage/media query access errors before app mount.
  }
})();
