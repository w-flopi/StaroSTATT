(() => {
  'use strict';

  // The keyboard can shrink and pan the visual viewport without changing dvh.
  const modal = document.getElementById('modal');
  const viewport = window.visualViewport;
  if (viewport) {
    let frame;
    function fitLesson() {
      frame = 0;
      if (!modal.open || Math.abs(viewport.scale - 1) > 0.01) return;
      const fields = modal.querySelector('.lesson-fields');
      if (!fields) return;
      const top = Math.max(0, viewport.offsetTop);
      const height = viewport.height;
      modal.style.setProperty('--lesson-height', height + 'px');
      modal.style.setProperty('--lesson-top', top + 'px');
      modal.style.setProperty('--lesson-bottom', Math.max(0, innerHeight - top - height) + 'px');
      modal.classList.toggle('compact-lesson', height < 360);

      const control = document.activeElement;
      if (!fields.contains(control)) return;
      const area = fields.getBoundingClientRect();
      const rect = control.getBoundingClientRect();
      if (rect.bottom > area.bottom) fields.scrollTop += rect.bottom - area.bottom + 8;
      else if (rect.top < area.top) fields.scrollTop -= area.top - rect.top + 8;
    }
    function scheduleFit() {
      if (modal.open && !frame) frame = requestAnimationFrame(fitLesson);
    }
    new MutationObserver(scheduleFit).observe(modal, {
      childList: true, attributes: true, attributeFilter: ['open']
    });
    viewport.addEventListener('resize', scheduleFit);
    viewport.addEventListener('scroll', scheduleFit);
    window.addEventListener('resize', scheduleFit);
    scheduleFit();
  }

  // Leave the injected badge intact. Keep the dock above its collapsed frame.
  let badge;
  const measure = () => {
    const height = badge?.offsetHeight || 0;
    // A user-opened Netlify popover is temporary and should not move the page.
    if (height <= 120) document.body.style.setProperty('--badge-height', height + 'px');
  };
  const sizes = new ResizeObserver(measure);
  function watchBadge() {
    const next = document.getElementById('nl-badge-frame');
    if (next === badge) return;
    sizes.disconnect();
    badge = next;
    if (badge) sizes.observe(badge);
    measure();
  }
  new MutationObserver(watchBadge).observe(document.body, { childList: true });
  watchBadge();
})();
