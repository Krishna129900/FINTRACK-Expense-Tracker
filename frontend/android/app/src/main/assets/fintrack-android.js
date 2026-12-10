(function () {
  if (window.__fintrackAndroidInitialized) return;
  window.__fintrackAndroidInitialized = true;

  var scheduled = false;
  var bypassCameraIntercept = false;
  var bypassQrIntercept = false;
  var bypassPickerIntercept = false;
  var pendingConfirmToast = false;
  var lastPickedMeta = null;

  function getPlugin() {
    return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FinTrackScanner
      ? window.Capacitor.Plugins.FinTrackScanner
      : null;
  }

  function isDarkTheme() {
    return document.documentElement.classList.contains("dark");
  }

  function base64ToFile(base64, filename, mimeType) {
    var byteChars = atob(base64);
    var byteNums = new Array(byteChars.length);
    for (var i = 0; i < byteChars.length; i++) {
      byteNums[i] = byteChars.charCodeAt(i);
    }
    var blob = new Blob([new Uint8Array(byteNums)], { type: mimeType || "application/octet-stream" });
    return new File([blob], filename || "receipt", { type: mimeType || "application/octet-stream" });
  }

  function setReactInputValue(inputEl, val) {
    if (!inputEl) return;
    var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    if (setter) {
      setter.call(inputEl, val);
    } else {
      inputEl.value = val;
    }
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    inputEl.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function dispatchFileToInput(inputEl, file) {
    if (!inputEl || !file) return false;
    var dt = new DataTransfer();
    dt.items.add(file);
    inputEl.files = dt.files;
    inputEl.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function findActionButton(matchTexts) {
    var buttons = Array.prototype.slice.call(document.querySelectorAll("button"));
    for (var i = 0; i < buttons.length; i++) {
      var txt = (buttons[i].textContent || "").toLowerCase();
      for (var j = 0; j < matchTexts.length; j++) {
        if (txt.indexOf(matchTexts[j].toLowerCase()) !== -1) {
          return buttons[i];
        }
      }
    }
    return null;
  }

  function showInlineAndroidAlert(message) {
    var old = document.getElementById("ft-android-notice");
    if (old) old.remove();

    var heading = Array.prototype.slice
      .call(document.querySelectorAll("h2"))
      .find(function (el) {
        return (el.textContent || "").toUpperCase().indexOf("SMART ADD TRANSACTION") !== -1;
      });
    var container = heading ? heading.closest("div.space-y-4") : null;
    if (!container) return;

    var box = document.createElement("div");
    box.id = "ft-android-notice";
    box.className =
      "p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs flex items-center justify-between gap-2 " +
      (isDarkTheme() ? "text-amber-300" : "text-amber-800");
    var span = document.createElement("span");
    span.textContent = message;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Upload File";
    btn.style.backgroundColor = "#4361EE";
    btn.style.color = "#FFFFFF";
    btn.className =
      "px-3 py-1.5 rounded-lg font-semibold shrink-0";
    btn.addEventListener("click", function () {
      box.remove();
      var upBtn = findActionButton(["gallery upload", "upload receipt"]);
      if (upBtn) upBtn.click();
    });
    box.appendChild(span);
    box.appendChild(btn);
    container.insertBefore(box, container.children[2] || null);
  }

  function waitForElement(selector, callback, attemptsLeft) {
    var tries = typeof attemptsLeft === "number" ? attemptsLeft : 25;
    var el = document.querySelector(selector);
    if (el) {
      callback(el);
      return;
    }
    if (tries <= 0) return;
    setTimeout(function () {
      waitForElement(selector, callback, tries - 1);
    }, 45);
  }

  function mountPickedFileToGallery(file, previewObj) {
    lastPickedMeta = previewObj || { name: file.name, mimeType: file.type, dataUrl: null };
    var sourceTag = previewObj && previewObj.source ? previewObj.source : "gallery";
    var galleryInput = document.querySelector('input[accept*=".pdf"]');
    if (!galleryInput) {
      var upBtn = findActionButton(["gallery upload", "upload receipt"]);
      if (upBtn) upBtn.click();
      waitForElement('input[accept*=".pdf"]', function (inp) {
        if (sourceTag === "camera") inp.dataset.ftCaptureSource = "camera";
        dispatchFileToInput(inp, file);
        renderPickedPreviewBar();
      });
      return;
    }
    if (sourceTag === "camera") galleryInput.dataset.ftCaptureSource = "camera";
    dispatchFileToInput(galleryInput, file);
    renderPickedPreviewBar();
  }

  function mountQrImageToScanner(file) {
    var mediaDevices = navigator.mediaDevices;
    var origGetUserMedia =
      mediaDevices && mediaDevices.getUserMedia
        ? mediaDevices.getUserMedia.bind(mediaDevices)
        : null;
    if (mediaDevices && origGetUserMedia) {
      mediaDevices.getUserMedia = function () {
        return Promise.reject(
          Object.assign(new Error("Native Android QR active"), { name: "NotAllowedError" })
        );
      };
    }

    var qrBtn = findActionButton(["qr code scanner", "scan qr"]);
    if (qrBtn) {
      bypassQrIntercept = true;
      qrBtn.click();
      bypassQrIntercept = false;
    }

    waitForElement('input[accept="image/*"]:not([capture])', function (qrInput) {
      if (mediaDevices && origGetUserMedia) {
        mediaDevices.getUserMedia = origGetUserMedia;
      }
      dispatchFileToInput(qrInput, file);
    });
    setTimeout(function () {
      if (mediaDevices && origGetUserMedia) {
        mediaDevices.getUserMedia = origGetUserMedia;
      }
    }, 1200);
  }

  function renderPickedPreviewBar() {
    if (!lastPickedMeta) return;
    var dropInput = document.querySelector('input[accept*=".pdf"]');
    var dropzone = dropInput ? dropInput.closest("div.border-dashed") : null;
    if (!dropzone || !dropzone.parentElement) return;

    var bar = document.getElementById("ft-android-file-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "ft-android-file-bar";
      dropzone.parentElement.insertBefore(bar, dropzone.nextSibling);
    }

    var dark = isDarkTheme();
    bar.className =
      "mt-2 p-3 rounded-xl border flex items-center justify-between gap-2";
    bar.style.backgroundColor = dark ? "#101B3C" : "#F5F7FC";
    bar.style.borderColor = dark ? "rgba(231,235,243,0.16)" : "#E7EBF3";
    bar.style.color = dark ? "#FFFFFF" : "#101B3C";

    bar.innerHTML = "";
    var left = document.createElement("div");
    left.className = "flex items-center gap-2.5 min-w-0";

    if (lastPickedMeta.dataUrl && lastPickedMeta.mimeType !== "application/pdf") {
      var thumb = document.createElement("img");
      thumb.src = lastPickedMeta.dataUrl;
      thumb.alt = "Selected receipt";
      thumb.className = "w-10 h-10 rounded-lg object-cover border shrink-0";
      thumb.style.borderColor = dark ? "rgba(231,235,243,0.18)" : "#E7EBF3";
      left.appendChild(thumb);
    } else {
      var badge = document.createElement("span");
      badge.textContent = "PDF";
      badge.style.backgroundColor = "#4361EE";
      badge.style.color = "#FFFFFF";
      badge.className = "px-2 py-1 rounded-md text-[10px] font-bold shrink-0";
      left.appendChild(badge);
    }

    var nameEl = document.createElement("span");
    nameEl.textContent = lastPickedMeta.name || "Selected receipt";
    nameEl.className = "text-xs font-semibold truncate";
    left.appendChild(nameEl);

    var replaceBtn = document.createElement("button");
    replaceBtn.type = "button";
    replaceBtn.textContent = "Replace File";
    replaceBtn.style.backgroundColor = "#4361EE";
    replaceBtn.style.color = "#FFFFFF";
    replaceBtn.className =
      "px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0";
    replaceBtn.addEventListener("click", function () {
      openNativeDocumentPicker(false);
    });

    bar.appendChild(left);
    bar.appendChild(replaceBtn);
  }

  function openNativeDocumentPicker(imagesOnly) {
    var plugin = getPlugin();
    if (!plugin) return;

    plugin
      .pickReceiptDocument({ imagesOnly: Boolean(imagesOnly) })
      .then(function (res) {
        if (!res || res.status !== "picked" || !res.base64) return;
        var file = base64ToFile(res.base64, res.name, res.mimeType);
        if (imagesOnly) {
          var qrInput = document.querySelector('input[accept="image/*"]:not([capture])');
          if (qrInput) dispatchFileToInput(qrInput, file);
        } else {
          var dataUrl = "data:" + res.mimeType + ";base64," + res.base64;
          mountPickedFileToGallery(file, {
            name: res.name,
            mimeType: res.mimeType,
            dataUrl: dataUrl,
          });
        }
      })
      .catch(function (err) {
        showInlineAndroidAlert((err && err.message) || "Unable to read selected file.");
      });
  }

  function enhanceCardsAndHeader() {
    var headings = document.querySelectorAll("h2");
    for (var i = 0; i < headings.length; i++) {
      var h = headings[i];
      if ((h.textContent || "").trim() === "Smart Add TransactionOCR + QR + AI" ||
          (h.textContent || "").indexOf("Smart Add Transaction") !== -1) {
        if (h.firstChild && h.firstChild.nodeType === 3 && h.firstChild.nodeValue.trim() === "Smart Add Transaction") {
          h.firstChild.nodeValue = "SMART ADD TRANSACTION ";
        }
      }
    }

    var plugin = getPlugin();
    var allBtns = document.querySelectorAll("button");
    for (var j = 0; j < allBtns.length; j++) {
      var btn = allBtns[j];
      if (btn.dataset.ftAndroidBound === "1") continue;

      var titleP = btn.querySelector("p.font-bold");
      var label = titleP ? (titleP.textContent || "").trim().toLowerCase() : "";
      if (!label) continue;

      if (label === "camera scan" || label === "upload receipt" || label === "paste link" || label === "scan qr") {
        // Harmonize card surface with redesigned FINTRACK palette
        if (!isDarkTheme()) {
          btn.style.backgroundColor = "#FFFFFF";
        }
      }

      if (label === "camera scan") {
        titleP.textContent = "CAMERA SCAN";
        btn.dataset.ftAndroidBound = "1";
        btn.addEventListener(
          "click",
          function (e) {
            if (bypassCameraIntercept || !plugin) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            plugin
              .openCameraScanner({ mode: "camera", darkMode: isDarkTheme() })
              .then(function (res) {
                if (!res) return;
                if (res.status === "captured" && res.base64) {
                  var f = base64ToFile(res.base64, res.name || "camera-receipt.jpg", res.mimeType || "image/jpeg");
                  mountPickedFileToGallery(f, {
                    name: f.name,
                    mimeType: f.type,
                    source: "camera",
                    dataUrl: "data:" + f.type + ";base64," + res.base64,
                  });
                } else if (res.status === "permission_denied") {
                  showInlineAndroidAlert("Camera permission denied. Allow Camera access or upload a receipt image from Gallery.");
                } else if (res.status === "camera_unavailable") {
                  showInlineAndroidAlert("Camera unavailable on this device. Please use Gallery Upload instead.");
                }
              })
              .catch(function () {
                showInlineAndroidAlert("Could not open camera. Please use Gallery Upload.");
              });
          },
          true
        );
      } else if (label === "upload receipt") {
        titleP.textContent = "GALLERY UPLOAD";
        btn.dataset.ftAndroidBound = "1";
      } else if (label === "paste link") {
        titleP.textContent = "PASTE RECEIPT LINK";
        btn.dataset.ftAndroidBound = "1";
      } else if (label === "scan qr") {
        titleP.textContent = "QR CODE SCANNER";
        btn.dataset.ftAndroidBound = "1";
        btn.addEventListener(
          "click",
          function (e) {
            if (bypassQrIntercept || !plugin) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            plugin
              .openCameraScanner({ mode: "qr", darkMode: isDarkTheme() })
              .then(function (res) {
                if (!res) return;
                if (res.status === "qr_decoded" && res.qrPngBase64) {
                  var qrFile = base64ToFile(res.qrPngBase64, "qr-scan.png", "image/png");
                  mountQrImageToScanner(qrFile);
                } else if (res.status === "permission_denied") {
                  showInlineAndroidAlert("Camera permission denied for QR scan. You can upload a QR screenshot instead.");
                }
              })
              .catch(function () {
                showInlineAndroidAlert("QR camera scanner failed to launch. Try Gallery Upload.");
              });
          },
          true
        );
      }
    }
  }

  function enhanceGalleryDropzone() {
    var plugin = getPlugin();
    if (!plugin) return;

    var galleryInput = document.querySelector('input[accept*=".pdf"]');
    if (galleryInput) {
      var dropzone = galleryInput.closest("div.border-dashed");
      if (dropzone && dropzone.dataset.ftAndroidBound !== "1") {
        dropzone.dataset.ftAndroidBound = "1";
        dropzone.addEventListener(
          "click",
          function (e) {
            if (bypassPickerIntercept) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            openNativeDocumentPicker(false);
          },
          true
        );
      }
      renderPickedPreviewBar();
    } else {
      lastPickedMeta = null;
    }

    // Also wire QR image fallback button to Android native picker
    var qrFallbackBtn = findActionButton(["scan qr image", "upload qr screenshot"]);
    if (qrFallbackBtn && qrFallbackBtn.dataset.ftAndroidBound !== "1") {
      qrFallbackBtn.dataset.ftAndroidBound = "1";
      qrFallbackBtn.addEventListener(
        "click",
        function (e) {
          e.preventDefault();
          e.stopImmediatePropagation();
          openNativeDocumentPicker(true);
        },
        true
      );
    }
  }

  function setFirstTextNode(el, nextText) {
    if (!el) return;
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim()) {
        if (n.nodeValue !== nextText) {
          n.nodeValue = nextText;
        }
        return;
      }
    }
  }

  function enhancePasteLink() {
    var linkInput = document.getElementById("receipt-link-input");
    if (!linkInput || linkInput.dataset.ftAndroidBound === "1") return;
    linkInput.dataset.ftAndroidBound = "1";

    var row = linkInput.parentElement;
    if (!row) return;

    var processBtn = row.querySelector('button[type="submit"]');
    if (processBtn) {
      setFirstTextNode(processBtn, "Process Link");
    }

    var pasteBtn = document.createElement("button");
    pasteBtn.type = "button";
    pasteBtn.textContent = "Paste";
    pasteBtn.style.borderColor = "rgba(67, 97, 238, 0.35)";
    pasteBtn.style.backgroundColor = "rgba(67, 97, 238, 0.1)";
    pasteBtn.style.color = "#4361EE";
    pasteBtn.className =
      "px-3.5 py-2.5 rounded-xl text-xs font-bold border shrink-0";
    pasteBtn.addEventListener("click", function () {
      var plugin = getPlugin();
      if (plugin && plugin.getClipboardText) {
        plugin.getClipboardText().then(function (res) {
          if (res && res.text) {
            setReactInputValue(linkInput, res.text);
          } else {
            showInlineAndroidAlert("Clipboard is empty. Copy an HTTPS receipt or invoice link first.");
          }
        });
      } else if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard
          .readText()
          .then(function (txt) {
            if (txt) setReactInputValue(linkInput, txt.trim());
          })
          .catch(function () {});
      }
    });

    row.insertBefore(pasteBtn, processBtn || null);
  }

  function enhanceConfirmationButtons() {
    var submitBtns = document.querySelectorAll('form button[type="submit"]');
    var confirmBtn = null;
    for (var i = 0; i < submitBtns.length; i++) {
      var txt = (submitBtns[i].textContent || "").trim();
      if (txt.indexOf("Confirm & Add") !== -1) {
        confirmBtn = submitBtns[i];
        break;
      }
    }

    var existingExtras = document.getElementById("ft-android-confirm-actions");
    if (!confirmBtn) {
      if (existingExtras) existingExtras.remove();
      return;
    }

    setFirstTextNode(confirmBtn, "Confirm & Add");

    if (confirmBtn.dataset.ftAndroidConfirmHook !== "1") {
      confirmBtn.dataset.ftAndroidConfirmHook = "1";
      confirmBtn.addEventListener("click", function () {
        pendingConfirmToast = true;
        setTimeout(function () {
          pendingConfirmToast = false;
        }, 6000);
      });
    }

    if (existingExtras) return;

    var bar = confirmBtn.parentElement;
    if (!bar) return;

    var wrapper = document.createElement("div");
    wrapper.id = "ft-android-confirm-actions";
    wrapper.className = "flex flex-wrap items-center gap-2";

    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.textContent = "Edit Details";
    editBtn.style.borderColor = "rgba(67, 97, 238, 0.35)";
    editBtn.style.color = "#4361EE";
    editBtn.className =
      "px-3.5 py-2.5 rounded-xl text-xs font-bold border";
    editBtn.addEventListener("click", function () {
      var amtInput = document.getElementById("tx-amount");
      if (amtInput) {
        amtInput.scrollIntoView({ behavior: "smooth", block: "center" });
        amtInput.focus();
      }
    });

    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Cancel";
    cancelBtn.className =
      "px-3.5 py-2.5 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300";
    cancelBtn.addEventListener("click", function () {
      var resetBtn = findActionButton(["reset scanner"]);
      if (resetBtn) resetBtn.click();
    });

    wrapper.appendChild(editBtn);
    wrapper.appendChild(cancelBtn);
    bar.insertBefore(wrapper, confirmBtn);
  }

  function enhanceSuccessToast() {
    if (!pendingConfirmToast) return;
    var region = document.querySelector('[aria-live="polite"]');
    if (!region) return;
    var titles = region.querySelectorAll("p.font-semibold");
    for (var i = 0; i < titles.length; i++) {
      if ((titles[i].textContent || "").trim() === "Transaction Added") {
        setFirstTextNode(titles[i], "Transaction Added Successfully!");
        pendingConfirmToast = false;
      }
    }
  }

  function runEnhancements() {
    scheduled = false;
    enhanceSuccessToast();
    if (window.location.pathname.indexOf("/add-transaction") === -1) {
      return;
    }
    enhanceCardsAndHeader();
    enhanceGalleryDropzone();
    enhancePasteLink();
    enhanceConfirmationButtons();
  }

  var observer = new MutationObserver(function () {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(runEnhancements);
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });
  runEnhancements();
})();
