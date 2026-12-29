(() => {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* =========================================================
     1. 96-FRAME SCROLL-BASED CANVAS ANIMATION + CHOREOGRAPHY
     ========================================================= */
  const FRAME_COUNT = 96;
  const FRAME_PREFIX = './ezgif-frame-';
  const FRAME_EXT = '.jpg';
  const EASE_SPEED = 11;
  const CONCURRENCY = 6;

  const canvas = document.getElementById('frame-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const canvasTint = document.getElementById('canvas-tint');
  const scrollProgressEl = document.getElementById('scroll-progress');
  const siteHeader = document.getElementById('site-header');
  const heroWatermark = document.getElementById('hero-watermark');

  const frames = new Array(FRAME_COUNT);
  const loaded = new Array(FRAME_COUNT).fill(false);

  let canvasWidth = 0;
  let canvasHeight = 0;
  let lastDrawnIndex = -1;
  let currentProgress = 0;
  let targetProgress = 0;
  let rafId = null;
  let lastTime = 0;

  function getFrameSrc(index) {
    return `${FRAME_PREFIX}${String(index + 1).padStart(3, '0')}${FRAME_EXT}`;
  }

  function computeScrollProgress() {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    if (scrollable <= 0) return 0;
    return Math.min(1, Math.max(0, window.scrollY / scrollable));
  }

  function findClosestLoadedFrame(index) {
    if (loaded[index]) return index;
    for (let offset = 1; offset < FRAME_COUNT; offset++) {
      const back = index - offset;
      if (back >= 0 && loaded[back]) return back;
      const forward = index + offset;
      if (forward < FRAME_COUNT && loaded[forward]) return forward;
    }
    return -1;
  }

  function drawCover(img) {
    const imgW = img.naturalWidth;
    const imgH = img.naturalHeight;
    if (!imgW || !imgH || !canvasWidth || !canvasHeight) return;

    const imgAspect = imgW / imgH;
    const canvasAspect = canvasWidth / canvasHeight;

    let drawW;
    let drawH;
    let offsetX;
    let offsetY;

    if (canvasAspect > imgAspect) {
      drawW = canvasWidth;
      drawH = canvasWidth / imgAspect;
      offsetX = 0;
      offsetY = (canvasHeight - drawH) * 0.5;
    } else {
      drawH = canvasHeight;
      drawW = canvasHeight * imgAspect;
      offsetX = (canvasWidth - drawW) * 0.5;
      offsetY = 0;
    }

    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

    // Seamlessly remove the static bottom-right 4-point sparkle watermark baked into source frames
    // Non-destructive canvas blend using clean neighboring backdrop strips (zero file changes, zero CORS taint)
    const sx = 1126;
    const sw = 68;
    const syTop = 562;
    const syBot = 636;
    const patchY = 566;
    const patchH = 68;
    const scaleX = drawW / imgW;
    const scaleY = drawH / imgH;
    const dx = offsetX + sx * scaleX;
    const dw = sw * scaleX;
    const dy = offsetY + patchY * scaleY;
    const dh = patchH * scaleY;

    ctx.drawImage(img, sx, syTop, sw, 2, dx, dy, dw, dh);
    const steps = 16;
    const prevAlpha = ctx.globalAlpha;
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      ctx.globalAlpha = t * t * (3 - 2 * t); // smoothstep vertical blend
      const bandY = dy + (i / steps) * dh;
      const bandH = (dh / steps) + 0.75; // tiny overlap prevents hairline seams at fractional DPR
      ctx.drawImage(img, sx, syBot, sw, 2, dx, bandY, dw, bandH);
    }
    ctx.globalAlpha = prevAlpha;
  }

  function renderFrame(force = false) {
    const desiredIndex = Math.round(currentProgress * (FRAME_COUNT - 1));
    const indexToDraw = findClosestLoadedFrame(desiredIndex);
    if (indexToDraw === -1) return;
    if (!force && indexToDraw === lastDrawnIndex) return;

    drawCover(frames[indexToDraw]);
    lastDrawnIndex = indexToDraw;
  }

  function updateScrollEffects(progress) {
    // Top progress line
    if (scrollProgressEl) {
      scrollProgressEl.style.transform = `scaleX(${progress.toFixed(4)})`;
    }

    // Header glass background after hero top
    if (siteHeader) {
      siteHeader.classList.toggle('is-scrolled', window.scrollY > 36);
    }

    // Dynamic canvas contrast tint:
    // Clear in hero (0..0.12), deeper behind middle content (0.22..0.82), opens back up for final eye frame (0.9..1.0)
    if (canvasTint) {
      let tint = 0;
      if (progress < 0.14) {
        tint = (progress / 0.14) * 0.12;
      } else if (progress < 0.78) {
        tint = 0.12 + Math.min(1, (progress - 0.14) / 0.2) * 0.22;
      } else {
        tint = 0.34 - Math.min(1, (progress - 0.78) / 0.18) * 0.22;
      }
      canvasTint.style.opacity = tint.toFixed(3);
    }

    // Subtle parallax on hero watermark
    if (heroWatermark && !prefersReducedMotion.matches) {
      const yShift = Math.min(120, window.scrollY * 0.22);
      heroWatermark.style.transform = `translate3d(0, ${yShift.toFixed(1)}px, 0)`;
    }
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvasWidth = Math.max(1, Math.round(rect.width * dpr));
    canvasHeight = Math.max(1, Math.round(rect.height * dpr));

    if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
      canvas.width = canvasWidth;
      canvas.height = canvasHeight;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    renderFrame(true);
    updateScrollEffects(currentProgress);
  }

  function tick(now) {
    if (!lastTime) lastTime = now;
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (prefersReducedMotion.matches) {
      currentProgress = targetProgress;
    } else {
      const alpha = 1 - Math.exp(-EASE_SPEED * dt);
      currentProgress += (targetProgress - currentProgress) * alpha;
    }

    renderFrame();
    updateScrollEffects(currentProgress);

    if (Math.abs(targetProgress - currentProgress) > 0.0004) {
      rafId = requestAnimationFrame(tick);
    } else {
      currentProgress = targetProgress;
      renderFrame();
      updateScrollEffects(currentProgress);
      rafId = null;
      lastTime = 0;
    }
  }

  function scheduleTick() {
    if (rafId === null) {
      lastTime = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  function loadFrame(index) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';

      const finalize = () => {
        frames[index] = img;
        loaded[index] = true;
        const desired = Math.round(currentProgress * (FRAME_COUNT - 1));
        if (index === desired || lastDrawnIndex === -1) {
          renderFrame(true);
        }
        resolve();
      };

      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().then(finalize, finalize);
        } else {
          finalize();
        }
      };

      img.onerror = () => resolve();
      img.src = getFrameSrc(index);
    });
  }

  async function preloadFrames() {
    const initialIndex = Math.round(currentProgress * (FRAME_COUNT - 1));
    await loadFrame(initialIndex);

    const queue = [];
    const seen = new Set([initialIndex]);
    for (let i = 0; i < FRAME_COUNT; i += 6) {
      if (!seen.has(i)) {
        queue.push(i);
        seen.add(i);
      }
    }
    for (let i = 0; i < FRAME_COUNT; i++) {
      if (!seen.has(i)) {
        queue.push(i);
        seen.add(i);
      }
    }

    let cursor = 0;
    async function worker() {
      while (cursor < queue.length) {
        await loadFrame(queue[cursor++]);
      }
    }

    const workers = [];
    for (let i = 0; i < CONCURRENCY; i++) {
      workers.push(worker());
    }
    await Promise.all(workers);
  }

  // Initialize canvas scroll engine
  targetProgress = computeScrollProgress();
  currentProgress = targetProgress;
  resizeCanvas();
  preloadFrames();

  window.addEventListener('scroll', () => {
    targetProgress = computeScrollProgress();
    scheduleTick();
  }, { passive: true });

  window.addEventListener('resize', () => {
    targetProgress = computeScrollProgress();
    resizeCanvas();
    scheduleTick();
  }, { passive: true });

  /* =========================================================
     2. FULLSCREEN MENU OVERLAY
     ========================================================= */
  const menuOverlay = document.getElementById('menu-overlay');
  const menuOpenBtn = document.getElementById('menu-open-btn');
  const menuCloseBtn = document.getElementById('menu-close-btn');

  function setMenuOpen(open) {
    if (!menuOverlay) return;
    menuOverlay.classList.toggle('is-open', open);
    menuOverlay.setAttribute('aria-hidden', String(!open));
    menuOpenBtn?.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('menu-open', open);
  }

  menuOpenBtn?.addEventListener('click', () => setMenuOpen(true));
  menuCloseBtn?.addEventListener('click', () => setMenuOpen(false));
  document.querySelectorAll('[data-close-menu]').forEach((el) => {
    el.addEventListener('click', () => setMenuOpen(false));
  });

  /* =========================================================
     3. SCROLL-SPY ACTIVE NAV LINKS
     ========================================================= */
  const navLinks = Array.from(document.querySelectorAll('.nav-pill__link'));
  const sections = ['about', 'works', 'contact']
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  if ('IntersectionObserver' in window && sections.length) {
    const spy = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = `#${entry.target.id}`;
            navLinks.forEach((link) => {
              link.classList.toggle('is-active', link.getAttribute('href') === id);
            });
          }
        });
      },
      { rootMargin: '-38% 0px -50% 0px', threshold: 0 }
    );
    sections.forEach((section) => spy.observe(section));
  }

  /* =========================================================
     4. DISCIPLINE PILLS ACTIVE TOGGLE
     ========================================================= */
  const disciplinePills = Array.from(document.querySelectorAll('[data-service-target]'));
  disciplinePills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const key = pill.dataset.serviceTarget;
      disciplinePills.forEach((p) => p.classList.toggle('is-active', p.dataset.serviceTarget === key));
    });
  });

  /* =========================================================
     5. YOUTUBE THUMBNAIL GALLERY, BEFORE/AFTER SLIDERS & MODALS
     ========================================================= */
  const THUMBNAILS = [
    {
      id: 'who-controls',
      rank: 'TOP #01',
      featured: true,
      title: 'WHO CONTROLS?',
      category: ['documentary', 'finance'],
      niche: 'Documentary · Finance',
      desc: 'Puppet-master strings layered over a crumbling skyscraper chart and rim-lit executive portrait for instant authority.',
      beforeSrc: './assets/thumbnails/who-controls.jpg',
      afterSrc: './assets/thumbnails/who-controls.jpg',
      gradedMode: true,
      beforeLabel: 'RAW',
      afterLabel: 'FINAL',
      comparisonType: 'Raw Flat vs Final Grade',
      deliverable: 'Full Packaging + Grade',
      serviceValue: 'Branding System'
    },
    {
      id: 'craziest-podcast',
      rank: 'TOP #02',
      featured: true,
      title: "CRAZIEST PODCAST I'VE EVER DONE",
      category: ['podcast', 'documentary'],
      niche: 'Podcast · Documentary',
      desc: 'Hollywood-grade war scene depth with dual side-profile stares, barbed wire framing, and seated podcast tension.',
      beforeSrc: './assets/thumbnails/craziest-podcast.jpg',
      afterSrc: './assets/thumbnails/craziest-podcast.jpg',
      gradedMode: true,
      beforeLabel: 'RAW',
      afterLabel: 'FINAL',
      comparisonType: 'Raw Flat vs Final Grade',
      deliverable: 'Hero Podcast Thumbnail',
      serviceValue: 'Branding System'
    },
    {
      id: 'starting-with-zero',
      rank: 'TOP #03',
      featured: true,
      title: 'STARTING WITH $0',
      category: ['finance'],
      niche: 'Finance · US / UK / EU',
      desc: 'Pure high-CTR simplicity: burning dollar hook, red-bar contrast text, sharp eye contact, and candlestick backdrop.',
      beforeSrc: './assets/thumbnails/starting-with-zero.jpg',
      afterSrc: './assets/thumbnails/starting-with-zero.jpg',
      gradedMode: true,
      beforeLabel: 'RAW',
      afterLabel: 'FINAL',
      comparisonType: 'Raw Flat vs Final Grade',
      deliverable: 'A/B Test Ready Packaging',
      serviceValue: 'UI/UX Design'
    },
    {
      id: 'the-last-photo',
      rank: 'TOP #04',
      featured: true,
      title: 'THE LAST PHOTO',
      category: ['documentary'],
      niche: 'Documentary · True Crime',
      desc: 'Vintage camera prop, red-dashed newspaper focus point, and cinematic crimson rim lighting for maximum curiosity.',
      beforeSrc: './assets/thumbnails/the-last-photo.jpg',
      afterSrc: './assets/thumbnails/the-last-photo.jpg',
      gradedMode: true,
      beforeLabel: 'RAW',
      afterLabel: 'FINAL',
      comparisonType: 'Raw Flat vs Final Grade',
      deliverable: 'Documentary Key Visual',
      serviceValue: 'Branding System'
    },
    {
      id: 'who-wins-concept',
      rank: 'REAL BREAKDOWN',
      featured: true,
      title: 'WHO WINS IN 2027? — Concept Sketch → Final',
      category: ['finance', 'comparison', 'breakdown'],
      niche: 'Finance · Concept Breakdown',
      desc: 'Real side-by-side transformation from initial pencil hook sketch directly into the final polished YouTube thumbnail.',
      beforeSrc: './assets/thumbnails/who-wins-concept.jpg',
      afterSrc: './assets/thumbnails/who-wins-final.jpg',
      gradedMode: false,
      beforeLabel: 'CONCEPT',
      afterLabel: 'FINAL',
      comparisonType: 'Real Sketch → Final Design',
      deliverable: 'Concept + Full Execution',
      serviceValue: 'Branding System'
    },
    {
      id: 'one-actually-works',
      rank: 'TOP #06',
      featured: false,
      title: 'ONE ACTUALLY WORKS',
      category: ['comparison'],
      niche: 'Comparison · Review',
      desc: 'Clean focal product pop with subtle background blur, expressive scrutiny, and zero wasted pixels on mobile feeds.',
      beforeSrc: './assets/thumbnails/one-actually-works.jpg',
      afterSrc: './assets/thumbnails/one-actually-works.jpg',
      gradedMode: true,
      beforeLabel: 'RAW',
      afterLabel: 'FINAL',
      comparisonType: 'Raw Flat vs Final Grade',
      deliverable: 'Product Review Thumbnail',
      serviceValue: 'Website Design'
    },
    {
      id: 'terrorist-to-army',
      rank: 'PODCAST',
      featured: false,
      title: 'TERRORIST TO INDIAN ARMY',
      category: ['podcast', 'documentary'],
      niche: 'Podcast · Story',
      desc: 'Mirrored identity storytelling pairing dual flags, studio microphones, and warm explosive atmospheric lighting.',
      beforeSrc: './assets/thumbnails/terrorist-to-army.jpg',
      afterSrc: './assets/thumbnails/terrorist-to-army.jpg',
      gradedMode: true,
      beforeLabel: 'RAW',
      afterLabel: 'FINAL',
      comparisonType: 'Raw Flat vs Final Grade',
      deliverable: 'Podcast Packaging',
      serviceValue: 'Branding System'
    },
    {
      id: 'who-wins-ab',
      rank: 'REAL A/B PAIR',
      featured: false,
      title: 'WHO WINS IN 2027? — V1 → V2 Redesign',
      category: ['finance', 'comparison', 'breakdown'],
      niche: 'Finance · A/B Redesign',
      desc: 'Authentic V1 to V2 packaging redesign shifting from card clutter to stronger podium hierarchy and cleaner mobile read.',
      beforeSrc: './assets/thumbnails/who-wins-v1.jpg',
      afterSrc: './assets/thumbnails/who-wins-final.jpg',
      gradedMode: false,
      beforeLabel: 'V1 DRAFT',
      afterLabel: 'V2 FINAL',
      comparisonType: 'Real A/B Packaging Redesign',
      deliverable: '2-Variant A/B Test Set',
      serviceValue: 'Branding System'
    },
    {
      id: 'nikhil-kamath-brands',
      rank: 'FINANCE',
      featured: false,
      title: 'Nikhil Kamath — Brands Empire Collage',
      category: ['finance', 'documentary'],
      niche: 'Finance · Case Study',
      desc: 'High-contrast portrait anchored by four pinned brand cards on a vivid crimson border for instant feed interruption.',
      beforeSrc: './assets/thumbnails/nikhil-kamath-brands.jpg',
      afterSrc: './assets/thumbnails/nikhil-kamath-brands.jpg',
      gradedMode: true,
      beforeLabel: 'RAW',
      afterLabel: 'FINAL',
      comparisonType: 'Raw Flat vs Final Grade',
      deliverable: 'Business Essay Thumbnail',
      serviceValue: 'Branding System'
    },
    {
      id: 'ps-breakdown-ab',
      rank: 'REAL A/B PAIR',
      featured: false,
      title: 'Photoshop Breakdown — Laptop A/B Test',
      category: ['breakdown'],
      niche: 'Breakdown · Tutorial',
      desc: 'Direct A/B composition comparison testing full-laptop posture against tight headline peek framing.',
      beforeSrc: './assets/thumbnails/ps-breakdown-a.jpg',
      afterSrc: './assets/thumbnails/ps-breakdown-b.jpg',
      gradedMode: false,
      beforeLabel: 'VARIANT A',
      afterLabel: 'VARIANT B',
      comparisonType: 'Real A/B Layout Test',
      deliverable: 'Tutorial A/B Concept Pair',
      serviceValue: 'Branding System'
    },
    {
      id: 'zero-to-20lakh',
      rank: 'FINANCE',
      featured: false,
      title: '₹0 → ₹20 Lakh Trading Growth',
      category: ['finance'],
      niche: 'Finance · Trading',
      desc: 'Clear left-to-right growth arc framed by red-to-green candlesticks, crisp white polo contrast, and whiteboard prop.',
      beforeSrc: './assets/thumbnails/zero-to-20lakh.jpg',
      afterSrc: './assets/thumbnails/zero-to-20lakh.jpg',
      gradedMode: true,
      beforeLabel: 'RAW',
      afterLabel: 'FINAL',
      comparisonType: 'Raw Flat vs Final Grade',
      deliverable: 'Finance Packaging',
      serviceValue: 'UI/UX Design'
    },
    {
      id: 'ipod-vs-retro',
      rank: 'COMPARISON',
      featured: false,
      title: 'iPod Nano vs Retro Handheld Console',
      category: ['comparison'],
      niche: 'Comparison · Tech',
      desc: 'Symmetric blue-vs-red dual-product framing with a bright studio smile built for instant nostalgia clicks.',
      beforeSrc: './assets/thumbnails/ipod-vs-retro.jpg',
      afterSrc: './assets/thumbnails/ipod-vs-retro.jpg',
      gradedMode: true,
      beforeLabel: 'RAW',
      afterLabel: 'FINAL',
      comparisonType: 'Raw Flat vs Final Grade',
      deliverable: 'Tech Comparison Thumbnail',
      serviceValue: 'Branding System'
    },
    {
      id: 'govt-job-influencer',
      rank: 'PODCAST',
      featured: false,
      title: 'Govt Job → Full-Time Influencer',
      category: ['podcast'],
      niche: 'Podcast · Creator Journey',
      desc: 'Chalkboard editorial layout pairing dual host portraits with polaroid before/after career snapshots.',
      beforeSrc: './assets/thumbnails/govt-job-influencer.jpg',
      afterSrc: './assets/thumbnails/govt-job-influencer.jpg',
      gradedMode: true,
      beforeLabel: 'RAW',
      afterLabel: 'FINAL',
      comparisonType: 'Raw Flat vs Final Grade',
      deliverable: 'Podcast Episode Thumbnail',
      serviceValue: 'Branding System'
    },
    {
      id: 'myth-vs-science',
      rank: 'HEALTH',
      featured: false,
      title: 'MYTH vs SCIENCE: After Delivery',
      category: ['comparison'],
      niche: 'Comparison · Health',
      desc: 'Authoritative doctor portrait balanced with a clean 3-panel visual comparison and legible purple headline bar.',
      beforeSrc: './assets/thumbnails/myth-vs-science.jpg',
      afterSrc: './assets/thumbnails/myth-vs-science.jpg',
      gradedMode: true,
      beforeLabel: 'RAW',
      afterLabel: 'FINAL',
      comparisonType: 'Raw Flat vs Final Grade',
      deliverable: 'Educational Health Thumbnail',
      serviceValue: 'Branding System'
    }
  ];

  const thumbGrid = document.getElementById('thumb-grid');
  const filterBtns = Array.from(document.querySelectorAll('.filter-pill'));
  const detailModal = document.getElementById('project-detail-modal');
  const contactModal = document.getElementById('contact-modal');
  const projectForm = document.getElementById('project-form');
  const formSuccess = document.getElementById('form-success');
  const serviceSelect = document.getElementById('f-service');
  let activeProjectService = 'Branding System';

  // Store slider states for smooth auto-sweep + manual drag
  const sliderStates = [];

  function setSliderSplit(el, pct) {
    const clamped = Math.max(4, Math.min(96, pct));
    el.style.setProperty('--split', `${clamped.toFixed(2)}%`);
    return clamped;
  }

  function attachSliderBehavior(sliderEl, initialPct = 42, phaseOffset = 0) {
    const state = {
      el: sliderEl,
      pct: initialPct,
      phase: phaseOffset,
      paused: false,
      dragging: false
    };
    setSliderSplit(sliderEl, initialPct);

    const updateFromClientX = (clientX) => {
      const rect = sliderEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((clientX - rect.left) / rect.width) * 100;
      state.pct = setSliderSplit(sliderEl, pct);
    };

    sliderEl.addEventListener('pointerdown', (e) => {
      state.dragging = true;
      state.paused = true;
      sliderEl.classList.add('is-dragging');
      sliderEl.setPointerCapture?.(e.pointerId);
      updateFromClientX(e.clientX);
    });

    sliderEl.addEventListener('pointermove', (e) => {
      if (state.dragging) {
        updateFromClientX(e.clientX);
      } else if (e.pointerType === 'mouse') {
        state.paused = true;
        updateFromClientX(e.clientX);
      }
    });

    const endDrag = () => {
      state.dragging = false;
      sliderEl.classList.remove('is-dragging');
    };

    sliderEl.addEventListener('pointerup', endDrag);
    sliderEl.addEventListener('pointercancel', endDrag);
    sliderEl.addEventListener('pointerleave', () => {
      if (!state.dragging) state.paused = false;
    });

    sliderStates.push(state);
    return state;
  }

  function renderThumbnails() {
    if (!thumbGrid) return;
    thumbGrid.innerHTML = '';

    THUMBNAILS.forEach((item, index) => {
      const card = document.createElement('article');
      card.className = `thumb-card reveal${item.featured ? ' thumb-card--featured' : ''}`;
      card.dataset.categories = item.category.join(' ');
      card.innerHTML = `
        <div class="ba-slider${item.gradedMode ? ' ba-slider--graded' : ''}" data-thumb-id="${item.id}" aria-label="Before and after comparison for ${item.title}">
          <img class="ba-slider__img ba-slider__img--after" src="${item.afterSrc}" alt="${item.title} final thumbnail" loading="${index < 4 ? 'eager' : 'lazy'}" />
          <img class="ba-slider__img ba-slider__img--before" src="${item.beforeSrc}" alt="${item.title} before version" loading="${index < 4 ? 'eager' : 'lazy'}" />
          <span class="ba-badge ba-badge--before">${item.beforeLabel}</span>
          <span class="ba-badge ba-badge--after">${item.afterLabel}</span>
          <div class="ba-handle" aria-hidden="true">
            <div class="ba-handle__line"></div>
            <div class="ba-handle__knob">◄ ►</div>
          </div>
        </div>
        <div class="thumb-card__meta">
          <div>
            <h3 class="thumb-card__title">
              <span>${item.title}</span>
              <span class="thumb-card__rank">${item.rank}</span>
            </h3>
            <p class="thumb-card__desc">${item.desc}</p>
            <div class="thumb-card__tags">
              <span class="project-card__tag">${item.niche}</span>
              <span class="project-card__tag">${item.comparisonType}</span>
            </div>
          </div>
          <button class="thumb-card__expand" type="button" data-open-detail="${item.id}" aria-label="Expand ${item.title}">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M10 2h4v4M6 14H2v-4M14 2l-4.5 4.5M2 14l4.5-4.5" />
            </svg>
          </button>
        </div>
      `;

      thumbGrid.appendChild(card);
      const sliderEl = card.querySelector('.ba-slider');
      attachSliderBehavior(sliderEl, 46, index * 0.9);
      card.querySelector('[data-open-detail]')?.addEventListener('click', () => openThumbnailModal(item));
    });
  }

  // Smooth auto-sweep animation for Before/After dividers when not hovered/dragged
  if (!prefersReducedMotion.matches) {
    let sweepStart = performance.now();
    function sweepLoop(now) {
      const t = (now - sweepStart) / 1000;
      for (let i = 0; i < sliderStates.length; i++) {
        const s = sliderStates[i];
        if (s.paused || s.dragging) continue;
        // Gentle wave between 22% and 78%
        const wave = 50 + Math.sin(t * 0.85 + s.phase) * 28;
        s.pct += (wave - s.pct) * 0.08;
        setSliderSplit(s.el, s.pct);
      }
      requestAnimationFrame(sweepLoop);
    }
    requestAnimationFrame(sweepLoop);
  }

  renderThumbnails();

  // Filter pills logic
  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const filter = btn.dataset.filter;
      filterBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      document.querySelectorAll('.thumb-card').forEach((card) => {
        const cats = (card.dataset.categories || '').split(' ');
        const show = filter === 'all' || cats.includes(filter);
        card.hidden = !show;
      });
      // Re-sync scroll progress height after grid filtering
      targetProgress = computeScrollProgress();
      scheduleTick();
    });
  });

  // Modal Before/After slider
  const modalSliderEl = document.getElementById('modal-ba-slider');
  let modalSliderState = null;
  if (modalSliderEl) {
    modalSliderState = attachSliderBehavior(modalSliderEl, 44, 0);
  }

  function openModal(modal) {
    if (!modal) return;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
  }

  function closeAllModals() {
    [detailModal, contactModal].forEach((m) => {
      if (!m) return;
      m.classList.remove('is-open');
      m.setAttribute('aria-hidden', 'true');
    });
    document.body.classList.remove('modal-open');
  }

  function openThumbnailModal(item) {
    activeProjectService = item.serviceValue;
    document.getElementById('detail-tag').textContent = `${item.rank} · ${item.niche}`;
    document.getElementById('detail-title').textContent = item.title;
    document.getElementById('detail-desc').textContent = item.desc;
    document.getElementById('detail-client').textContent = item.niche;
    document.getElementById('detail-impact').textContent = item.comparisonType;
    document.getElementById('detail-deliverable').textContent = item.deliverable;

    const mAfter = document.getElementById('modal-ba-after');
    const mBefore = document.getElementById('modal-ba-before');
    mAfter.src = item.afterSrc;
    mBefore.src = item.beforeSrc;
    document.getElementById('modal-label-before').textContent = item.beforeLabel;
    document.getElementById('modal-label-after').textContent = item.afterLabel;
    modalSliderEl?.classList.toggle('ba-slider--graded', Boolean(item.gradedMode));
    if (modalSliderState) {
      modalSliderState.pct = 48;
      modalSliderState.paused = false;
      setSliderSplit(modalSliderEl, 48);
    }

    openModal(detailModal);
  }

  document.getElementById('detail-book-btn')?.addEventListener('click', () => {
    closeAllModals();
    if (serviceSelect) serviceSelect.value = activeProjectService;
    if (projectForm) projectForm.hidden = false;
    if (formSuccess) formSuccess.hidden = true;
    openModal(contactModal);
  });

  document.querySelectorAll('[data-open-project]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (projectForm) projectForm.hidden = false;
      if (formSuccess) formSuccess.hidden = true;
      openModal(contactModal);
    });
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });

  [detailModal, contactModal].forEach((modal) => {
    modal?.addEventListener('click', (e) => {
      if (e.target === modal) closeAllModals();
    });
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      setMenuOpen(false);
      closeAllModals();
    }
  });

  projectForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    projectForm.hidden = true;
    if (formSuccess) formSuccess.hidden = false;
    projectForm.reset();
  });

  document.getElementById('back-to-top')?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  /* =========================================================
     6. REVEAL OBSERVER & COUNTERS
     ========================================================= */
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        });
      },
      { threshold: 0.14 }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  // Smooth hero stat counters
  if (!prefersReducedMotion.matches) {
    document.querySelectorAll('[data-counter]').forEach((el) => {
      const target = parseInt(el.dataset.counter, 10);
      const suffix = el.dataset.suffix || '';
      const duration = 1100;
      const start = performance.now();

      function step(now) {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = `${Math.round(target * eased)}${suffix}`;
        if (t < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  }
})();
