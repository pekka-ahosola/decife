(function () {
  try {
    var root = document.documentElement;
    var t = localStorage.getItem("decife_theme") || "dark";
    var w = localStorage.getItem("decife_wallpaper") || "void";
    var sp = new URLSearchParams(window.location.search);
    var validViews = ["flagship", "current", "google", "mvp", "broadsheet", "radar", "pulse", "nayttamo", "menoo", "duunio", "alehaukka", "tuore"];
    var v = sp.get("v") || localStorage.getItem("decife_view") || "flagship";
    if (validViews.indexOf(v) < 0) v = "flagship";
    root.setAttribute("data-theme", t === "light" ? "light" : "dark");
    root.setAttribute("data-wallpaper", ["void", "sea", "land", "custom"].indexOf(w) >= 0 ? w : "void");
    root.setAttribute("data-view", v);
    var sheet = document.getElementById("view-stylesheet");
    if (sheet) sheet.setAttribute("href", "/styles/views/" + v + ".css?v=13");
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
