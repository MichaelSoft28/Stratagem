// If the app can't start, say why in plain words instead of leaving a blank page.
(function () {
  function stop(t) { if (window.stratagemReady) return; document.getElementById('load').classList.add('stuck'); document.getElementById('loadMsg').textContent = t; }
  if (location.protocol === 'file:') return stop('This page can’t run when it’s opened straight from a folder. Use the website link instead, or follow “Run it on your own computer” in the README.');
  var gl = null; try { gl = document.createElement('canvas').getContext('webgl2'); } catch (e) {}
  if (!gl) return stop('Your browser can’t draw 3D right now. Update it, or turn on “graphics acceleration” in its settings, then reload.');
  addEventListener('error', function (e) { if (!e.target || e.target === window || e.target.tagName === 'SCRIPT') stop('Something stopped Stratagem from loading. Reload the page, or try the latest Chrome, Edge, Firefox or Safari.'); }, true);
  setTimeout(function () { if (!window.stratagemReady) document.getElementById('loadMsg').textContent = 'Still loading. The first visit takes a little longer.'; }, 7000);
})();
