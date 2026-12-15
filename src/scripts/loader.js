(() => {
  "use strict";

  const loader = document.getElementById("page-loader");

  if (!loader) {
    return;
  }

  const HIDE_CLASS = "is-hidden";
  const FADE_DURATION = 400;
  // Do not intentionally delay access to ready content.
  const MIN_VISIBLE = 0;
  // Safety net: never keep visitors waiting longer than this.
  const MAX_VISIBLE = 3500;

  let hidden = false;

  function hideLoader() {
    if (hidden) {
      return;
    }

    hidden = true;
    loader.classList.add(HIDE_CLASS);

    window.setTimeout(() => {
      loader.remove();
    }, FADE_DURATION);
  }

  // Hide once the page has finished loading AND the minimum time has passed.
  // performance.now() counts from the start of navigation, so time already
  // spent loading is not added on top of the minimum.
  function hideWhenReady() {
    const remaining = Math.max(0, MIN_VISIBLE - performance.now());
    window.setTimeout(hideLoader, remaining);
  }

  if (document.readyState === "complete") {
    hideWhenReady();
  } else {
    window.addEventListener("load", hideWhenReady, { once: true });
  }

  window.setTimeout(hideLoader, MAX_VISIBLE);

})();
