(function () {
  try {
    var root = document.documentElement;
    var t = localStorage.getItem("decife_theme_v2") || "light";
    var w = localStorage.getItem("decife_wallpaper") || "void";
    var sp = new URLSearchParams(window.location.search);
    var meshParam = sp.get("mesh");
    var meshOn = meshParam === "1" || (meshParam !== "0" && localStorage.getItem("decife_mesh_mode") === "1");
    var viewId = meshOn ? "nayttamo" : "decife";
    var theme = t === "dark" ? "dark" : "light";
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-wallpaper", ["void", "sea", "land", "custom"].indexOf(w) >= 0 ? w : "void");
    root.setAttribute("data-view", viewId);
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", theme === "dark" ? "#111316" : "#f7f8fa");
    var sheet = document.getElementById("view-stylesheet");
    if (sheet) sheet.setAttribute("href", "/styles/views/" + viewId + ".css?v=17");
    if (w === "custom") {
      var custom = localStorage.getItem("decife_custom_wallpaper") || "";
      if (custom.indexOf("https://") === 0 || custom.indexOf("http://") === 0 || custom.indexOf("data:image/") === 0) {
        root.style.setProperty("--custom-wallpaper", 'url("' + custom.replace(/"/g, "%22") + '")');
      } else if (/^#[0-9a-fA-F]{3,8}$/.test(custom)) {
        root.style.setProperty("--custom-bg-color", custom);
      }
    }
  } catch (e) {}
})();
