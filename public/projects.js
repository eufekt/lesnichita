// Projects are described in /projects.json.
// Thumbnails prefer local pre-optimized assets (`thumb`) for instant loading,
// falling back to Are.na's public API when only `meta_image` is provided.
//   GET https://api.are.na/v3/blocks/:id
//   GET https://api.are.na/v3/channels/:slug/contents
// No token is required for public channels. Channel order follows Are.na's
// default (position_desc): the latest connection first.

(function () {
  var API = "https://api.are.na/v3";
  var BACKDROP_CHANNEL = "https://www.are.na/la-src/rt-66zg54zmfqs";
  var BACKDROP_FALLBACK = "/assets/bg.webp";

  function h(tag, props, children) {
    var node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (key) {
        var value = props[key];
        if (value == null || value === false) return;
        if (key === "text") node.textContent = value;
        else node.setAttribute(key, value);
      });
    }
    (children || []).forEach(function (child) {
      if (child) node.appendChild(child);
    });
    return node;
  }

  // Arrows tell the two kinds of link apart: ↗ leaves the site in a new tab, → opens a detail page here.
  // U+FE0E keeps ↗ a plain glyph, since some phones draw it as an emoji.
  function arrow(kind) {
    return h("span", {
      class: "arrow arrow--" + kind,
      "aria-hidden": "true",
      text: kind === "out" ? "\u2197\uFE0E" : "\u2192"
    });
  }

  function newTabHint() {
    return h("span", { class: "visually-hidden", text: " (opens in a new tab)" });
  }

  function fetchJson(url) {
    var controller = new AbortController();
    var timer = setTimeout(function () {
      controller.abort();
    }, 15000);
    return fetch(url, { signal: controller.signal }).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function loadProjects() {
    return fetchJson("/projects.json").then(function (data) {
      return Array.isArray(data) ? data : [];
    });
  }

  function blockId(value) {
    var match = String(value || "").match(/are\.na\/block\/(\d+)/);
    return match ? match[1] : null;
  }

  function channelSlug(value) {
    if (!value) return null;
    try {
      var url = new URL(value);
      if (!/(^|\.)are\.na$/.test(url.hostname)) return value;
      var parts = url.pathname.split("/").filter(Boolean);
      return parts[parts.length - 1] || null;
    } catch (e) {
      return value;
    }
  }

  function slugFromPath() {
    var parts = location.pathname.split("/").filter(Boolean);
    var index = parts.indexOf("projects");
    if (index === -1 || !parts[index + 1]) return "";
    try {
      return decodeURIComponent(parts[index + 1]);
    } catch (e) {
      return parts[index + 1];
    }
  }

  function displayHost(value) {
    try {
      return new URL(value).host;
    } catch (e) {
      return value;
    }
  }

  function isGif(image) {
    return image.content_type === "image/gif" || /\.gif(\?|#|$)/i.test(image.src || "");
  }

  // GIFs use the original file so they keep animating. Stills use a resized
  // Are.na version (small on the homepage, large on the project page).
  function rendition(image, size) {
    if (!image || !image.src) return null;
    var version = image[size] || image.large || image.medium || image.small;
    if (isGif(image) || !version || !version.src) {
      return { src: image.src, width: image.width, height: image.height };
    }
    var chosen = {
      src: version.src,
      width: version.width || image.width,
      height: version.height || image.height
    };
    if (version.src_2x && version.src_2x !== version.src) {
      chosen.srcset = version.src + " 1x, " + version.src_2x + " 2x";
    }
    return chosen;
  }

  function resolveMetaImage(metaImage, size) {
    if (!metaImage) return Promise.resolve(null);
    var id = blockId(metaImage);
    if (!id) return Promise.resolve({ src: metaImage });
    return fetchJson(API + "/blocks/" + encodeURIComponent(id)).then(function (block) {
      return rendition(block.image, size);
    });
  }

  function applyImage(img, chosen) {
    img.src = chosen.src;
    img.alt = chosen.alt || "";
    if (chosen.width) img.setAttribute("width", String(chosen.width));
    if (chosen.height) img.setAttribute("height", String(chosen.height));
    if (chosen.srcset) img.setAttribute("srcset", chosen.srcset);
    img.decoding = "async";
  }

  function groupByCategory(projects) {
    var order = [];
    var buckets = {};
    projects.forEach(function (project) {
      if (!project || !project.slug || !project.title) return;
      var category = project.category || "other";
      if (!buckets[category]) {
        buckets[category] = [];
        order.push(category);
      }
      buckets[category].push(project);
    });
    return order.map(function (name) {
      return { name: name, items: buckets[name] };
    });
  }

  function buildPreviewImg(chosen, index) {
    var img = h("img", { class: "preview-img", alt: "" });
    chosen.alt = "";
    applyImage(img, chosen);
    if (index < 3) {
      img.setAttribute("fetchpriority", "high");
    } else if (index >= 6) {
      img.loading = "lazy";
    }
    return img;
  }

  function categoryFromSearch(categories) {
    try {
      var value = new URLSearchParams(location.search).get("category");
      if (!value) return null;
      return categories.indexOf(value) !== -1 ? value : null;
    } catch (e) {
      return null;
    }
  }

  function renderCategories(nav, categories, activeCategory, onSelect) {
    nav.textContent = "";
    var list = h("ul");
    var entries = [{ label: "all", value: null, href: "/" }].concat(
      categories.map(function (name) {
        return {
          label: name,
          value: name,
          href: "/?category=" + encodeURIComponent(name)
        };
      })
    );

    entries.forEach(function (entry) {
      var isActive = activeCategory === entry.value;
      var link = h("a", {
        href: entry.href,
        text: entry.label,
        "aria-current": isActive ? "true" : null
      });
      if (onSelect) {
        link.addEventListener("click", function (event) {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
            return;
          }
          event.preventDefault();
          onSelect(entry.value, entry.href);
        });
      }
      list.appendChild(h("li", null, [link]));
    });

    nav.appendChild(list);
    var current = list.querySelector('a[aria-current="true"]');
    if (current) tiltRings(current);
  }

  function renderHome(root, projects, activeCategory) {
    root.textContent = "";
    var groups = groupByCategory(projects);
    if (activeCategory) {
      groups = groups.filter(function (group) {
        return group.name === activeCategory;
      });
    }
    var rowIndex = 0;

    groups.forEach(function (group) {
      var headingId = "cat-" + group.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      var list = h("ul", { class: "project-list" });

      group.items.forEach(function (project) {
        var idx = rowIndex;
        rowIndex += 1;
        var external = !!(project.external && project.url);
        var href = external ? project.url : "/projects/" + encodeURIComponent(project.slug) + "/";
        var newTab = external ? { target: "_blank", rel: "noopener noreferrer" } : {};
        var desc = project.short_description || project.description || "";
        var box = h("span", { class: "preview-box" });

        if (project.thumb) {
          box.appendChild(buildPreviewImg({ src: project.thumb }, idx));
        } else if (project.meta_image) {
          resolveMetaImage(project.meta_image, "small").then(function (chosen) {
            if (!chosen) return;
            box.appendChild(buildPreviewImg(chosen, idx));
          }).catch(function () {});
        }

        var row = h("li", { class: "project-row" }, [
          h("div", { class: "project-preview" }, [
            h("a", {
              class: "preview-link",
              href: href,
              target: newTab.target,
              rel: newTab.rel,
              tabindex: "-1",
              "aria-hidden": "true"
            }, [box])
          ]),
          h("div", { class: "project-title" }, [
            h("a", {
              href: href,
              target: newTab.target,
              rel: newTab.rel,
              text: project.title
            }, [arrow(external ? "out" : "in"), external ? newTabHint() : null])
          ]),
          h("div", { class: "project-desc", text: desc })
        ]);

        list.appendChild(row);
      });

      var section = h("section", {
        class: "category",
        "aria-labelledby": headingId
      }, [
        h("h2", { id: headingId, text: group.name }),
        list
      ]);

      root.appendChild(section);
    });
  }

  function imageItem(block, chosen) {
    var img = h("img");
    chosen.alt = (block.image && block.image.alt_text) || block.title || "";
    applyImage(img, chosen);
    img.loading = "lazy";
    var link = h("a", {
      class: "image-link",
      href: "https://www.are.na/block/" + block.id
    }, [img]);
    return h("li", null, [link]);
  }

  function fetchChannel(slug, onPage) {
    function pageAt(n) {
      var url = API + "/channels/" + encodeURIComponent(slug) +
        "/contents?per=100&sort=position_desc&page=" + n;
      return fetchJson(url).then(function (body) {
        onPage(body.data || []);
        if (body.meta && body.meta.has_more_pages) {
          var next = body.meta.next_page || (n + 1);
          return new Promise(function (resolve) {
            setTimeout(resolve, 300);
          }).then(function () {
            return pageAt(next);
          });
        }
      });
    }
    return pageAt(1);
  }

  function renderProject(root, project) {
    root.textContent = "";
    if (!project) {
      root.appendChild(h("p", { text: "This project is not listed." }));
      return;
    }

    document.title = project.title + " - Nichita Hariton";
    var description = document.querySelector('meta[name="description"]');
    if (description && project.description) {
      description.setAttribute("content", project.description);
    }

    root.appendChild(h("h1", { text: project.title }));

    var metaParts = [];
    if (project.category) metaParts.push(project.category);
    if (project.date) metaParts.push(String(project.date));
    if (metaParts.length) {
      root.appendChild(h("p", { class: "project-meta", text: metaParts.join(", ") }));
    }

    if (project.description) {
      root.appendChild(h("p", { class: "project-description", text: project.description }));
    }

    if (project.body) {
      var paragraphs = Array.isArray(project.body) ? project.body : [project.body];
      paragraphs.forEach(function (para) {
        if (para) root.appendChild(h("p", { class: "project-body", text: para }));
      });
    }

    if (project.url) {
      root.appendChild(h("p", { class: "project-link" }, [
        h("a", {
          href: project.url,
          target: "_blank",
          rel: "noopener noreferrer",
          text: displayHost(project.url)
        }, [arrow("out"), newTabHint()])
      ]));
    }

    if (project.tags && project.tags.length) {
      root.appendChild(h("p", { class: "project-tags", text: project.tags.join(", ") }));
    }

    if (project.meta_image) {
      var metaSlot = h("div", { class: "meta-slot" });
      root.appendChild(metaSlot);
      resolveMetaImage(project.meta_image, "large").then(function (chosen) {
        if (!chosen) {
          metaSlot.remove();
          return;
        }
        var metaId = blockId(project.meta_image);
        var meta = h("a", {
          class: "image-link",
          href: metaId ? "https://www.are.na/block/" + metaId : project.meta_image
        });
        var img = h("img", { class: "meta-image" });
        chosen.alt = project.title;
        applyImage(img, chosen);
        meta.appendChild(img);
        metaSlot.appendChild(meta);
      }).catch(function () {
        metaSlot.remove();
      });
    }

    if (project.arena_channel) {
      root.appendChild(h("p", null, [
        h("a", {
          href: project.arena_channel,
          target: "_blank",
          rel: "noopener noreferrer",
          text: "are.na"
        }, [arrow("out"), newTabHint()])
      ]));
    }

    var slug = channelSlug(project.arena_channel);
    if (!slug) return;

    var status = h("p", { class: "project-status", text: "loading" });
    var images = h("ul", { class: "images", "aria-label": "Channel images" });
    root.appendChild(status);
    root.appendChild(images);

    var count = 0;
    fetchChannel(slug, function (blocks) {
      blocks.forEach(function (block) {
        if (!block || block.state === "failed" || !block.image) return;
        var chosen = rendition(block.image, "large");
        if (!chosen) return;
        images.appendChild(imageItem(block, chosen));
        count += 1;
      });
      if (count > 0 && status.parentNode) status.remove();
    }).then(function () {
      if (count === 0) status.textContent = "This channel has no images.";
    }).catch(function () {
      if (count > 0) {
        images.appendChild(h("li", null, [
          h("p", { text: "Some later images in this channel could not be loaded." })
        ]));
        return;
      }
      status.textContent = "";
      status.appendChild(document.createTextNode("The channel images could not be loaded. "));
      status.appendChild(h("a", { href: project.arena_channel, text: "are.na" }));
    });
  }

  // Background picture: a random image block from BACKDROP_CHANNEL on every page load.

  function randomItem(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function lastBackdrop(id) {
    try {
      if (id) localStorage.setItem("backdrop", id);
      return localStorage.getItem("backdrop");
    } catch (e) {
      return null;
    }
  }

  function randomBlock(slug) {
    function pageAt(n) {
      return fetchJson(API + "/channels/" + encodeURIComponent(slug) +
        "/contents?per=100&sort=position_desc&page=" + n);
    }
    function pick(body) {
      var blocks = (body.data || []).filter(function (block) {
        // Links and embeds carry an image too, but it is a page screenshot, not a picture.
        return block && block.type === "Image" && block.state !== "failed" && block.image && block.image.src;
      });
      // Skip the picture shown last time, so a reload always changes it.
      var last = lastBackdrop();
      var fresh = blocks.filter(function (block) {
        return String(block.id) !== last;
      });
      return randomItem(fresh.length ? fresh : blocks) || null;
    }
    return pageAt(1).then(function (first) {
      // Draw over the whole channel, so blocks on a short last page are not favoured.
      var total = (first.meta && first.meta.total_count) || 0;
      var page = Math.floor(Math.random() * total / 100) + 1;
      if (page === 1) return pick(first);
      return pageAt(page).then(pick).then(function (block) {
        return block || pick(first);
      }, function () {
        return pick(first);
      });
    });
  }

  function startBackdrop() {
    var root = document.documentElement;
    var SVG = "http://www.w3.org/2000/svg";
    var img = h("img", { alt: "", draggable: "false" });
    var pane = h("div", { class: "backdrop", "aria-hidden": "true" }, [img]);
    var corner = h("button", { class: "corner", type: "button" });
    var caption = h("p", { class: "backdrop-caption", hidden: "" });
    var hasCaption = false;

    var svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("aria-hidden", "true");
    var triangle = document.createElementNS(SVG, "polygon");
    triangle.setAttribute("points", "0,0 100,100 0,100");
    svg.appendChild(triangle);
    corner.appendChild(svg);

    function isOpen() {
      return root.classList.contains("backdrop-open");
    }

    // Hand the visible part over between the still picture (a transform) and the
    // open one (scroll offsets), so it does not jump when the page hides or returns.
    function switchTo(open) {
      var box = img.getBoundingClientRect();
      root.classList.toggle("backdrop-open", open);
      if (open) {
        pane.scrollLeft = -box.left;
        pane.scrollTop = -box.top;
        return;
      }
      pane.scrollLeft = 0;
      pane.scrollTop = 0;
      [["--x", -box.left, box.width - pane.clientWidth], ["--y", -box.top, box.height - pane.clientHeight]].forEach(function (axis) {
        var spare = axis[2];
        pane.style.setProperty(axis[0], spare > 1 ? Math.min(1, Math.max(0, axis[1] / spare)) : 0.5);
      });
    }

    function setOpen(open) {
      switchTo(open);
      corner.setAttribute("aria-label", open ? "Back to the page" : "View the background picture");
      caption.hidden = !open || !hasCaption;
      if (open) {
        pane.removeAttribute("aria-hidden");
        pane.setAttribute("role", "region");
        pane.setAttribute("aria-label", "Background picture");
        pane.tabIndex = 0;
      } else {
        pane.setAttribute("aria-hidden", "true");
        pane.removeAttribute("tabindex");
      }
    }

    function show(chosen, block) {
      img.onload = function () {
        pane.style.setProperty("--ratio", img.naturalWidth / img.naturalHeight);
        if (isOpen()) {
          pane.scrollLeft = (pane.scrollWidth - pane.clientWidth) / 2;
          pane.scrollTop = (pane.scrollHeight - pane.clientHeight) / 2;
        }
        if (!block) return;
        lastBackdrop(String(block.id));
        img.alt = (block.image && block.image.alt_text) || block.title || "";
        caption.appendChild(h("a", {
          href: "https://www.are.na/block/" + block.id,
          target: "_blank",
          rel: "noopener noreferrer",
          text: block.title || "untitled"
        }, [arrow("out"), newTabHint()]));
        hasCaption = true;
        caption.hidden = !isOpen();
      };
      img.onerror = block ? function () {
        img.removeAttribute("srcset");
        show({ src: BACKDROP_FALLBACK }, null);
      } : null;
      if (chosen.srcset) img.srcset = chosen.srcset;
      img.src = chosen.src;
    }

    corner.addEventListener("click", function () {
      setOpen(!isOpen());
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && isOpen()) {
        setOpen(false);
        corner.focus();
      }
    });
    // Touch already drags a scrolling box. Give the mouse the same.
    var drag = null;
    pane.addEventListener("pointerdown", function (event) {
      if (event.pointerType !== "mouse" || event.button !== 0 || !isOpen()) return;
      drag = { x: event.clientX + pane.scrollLeft, y: event.clientY + pane.scrollTop };
      pane.setPointerCapture(event.pointerId);
      pane.classList.add("is-dragging");
    });
    pane.addEventListener("pointermove", function (event) {
      if (!drag) return;
      pane.scrollLeft = drag.x - event.clientX;
      pane.scrollTop = drag.y - event.clientY;
    });
    pane.addEventListener("lostpointercapture", function () {
      drag = null;
      pane.classList.remove("is-dragging");
    });

    root.classList.add("has-backdrop");
    document.body.insertBefore(pane, document.body.firstChild);
    setOpen(false);
    document.body.appendChild(corner);
    document.body.appendChild(caption);

    randomBlock(channelSlug(BACKDROP_CHANNEL)).then(function (block) {
      if (!block) throw new Error("no images");
      show(rendition(block.image, "large"), block);
    }).catch(function () {
      show({ src: BACKDROP_FALLBACK }, null);
    });
  }

  // Hover rings: pick the tilt that moves the ends of the two ellipses the same distance on every link.
  var RING_SHIFT = 3; // px
  var RING_SIDE = 0.9; // em, matches the inset of a::before in style.css

  function tiltRings(link) {
    var half = link.offsetWidth / 2 + RING_SIDE * parseFloat(getComputedStyle(link).fontSize);
    link.style.setProperty("--tilt", Math.asin(Math.min(1, RING_SHIFT / half)) + "rad");
  }

  function startRings() {
    // Measured on hover or focus, so it holds after a resize. A project row rings its title.
    function onEnter(event) {
      var target = event.target;
      if (!target.closest) return;
      var row = target.closest(".project-row");
      var link = row ? row.querySelector(".project-title a") : target.closest("a");
      if (link) tiltRings(link);
    }
    document.addEventListener("pointerover", onEnter);
    document.addEventListener("focusin", onEnter);
  }

  function start() {
    startBackdrop();
    startRings();

    var section = document.querySelector("[data-projects]");
    var page = document.querySelector("[data-project-page]");
    var categoriesNav = document.querySelector("[data-categories]");
    if (!section && !page && !categoriesNav) return;

    loadProjects().then(function (projects) {
      var categories = groupByCategory(projects).map(function (group) {
        return group.name;
      });

      if (section) {
        function syncHome() {
          var active = categoryFromSearch(categories);
          renderHome(section, projects, active);
          if (categoriesNav) {
            renderCategories(categoriesNav, categories, active, function (next, href) {
              if (next === active) return;
              history.pushState(null, "", href);
              syncHome();
            });
          }
        }
        syncHome();
        window.addEventListener("popstate", syncHome);
      }

      if (!page) return;
      var slug = slugFromPath();
      var project = null;
      for (var i = 0; i < projects.length; i += 1) {
        if (projects[i].slug === slug) {
          project = projects[i];
          break;
        }
      }
      if (categoriesNav) {
        var currentCategory = project ? (project.category || "other") : undefined;
        renderCategories(categoriesNav, categories, currentCategory, null);
      }
      renderProject(page, project);
    }).catch(function () {
      if (section) {
        section.appendChild(h("p", { text: "Projects could not be loaded." }));
      }
      if (page) {
        page.textContent = "";
        page.appendChild(h("p", { text: "This project could not be loaded." }));
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
