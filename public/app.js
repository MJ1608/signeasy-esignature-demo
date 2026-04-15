// ---------- State ----------
let uploadedDoc = null; // { id, name }
let envelopeId = null;
let signerEmailForUrl = null;
let signedFileId = null;
let pollingInterval = null;

// ---------- DOM refs ----------
const $ = (sel) => document.querySelector(sel);
const fileInput = $('#file-input');
const fileDrop = $('#file-drop');
const fileNameEl = $('#file-name');
const uploadBtn = $('#upload-btn');
const uploadForm = $('#upload-form');
const uploadResult = $('#upload-result');

const sendForm = $('#send-form');
const sendBtn = $('#send-btn');
const sendResult = $('#send-result');

const refreshBtn = $('#refresh-btn');
const downloadBtn = $('#download-btn');
const trackResult = $('#track-result');

const lookupBtn = $('#lookup-btn');
const lookupId = $('#lookup-id');

// ---------- Helpers ----------
function showResult(el, msg, type) {
  el.textContent = msg;
  el.className = `result ${type}`;
  el.classList.remove('hidden');
}

function setLoading(btn, loading, text) {
  if (loading) {
    btn.disabled = true;
    btn.dataset.origText = btn.textContent;
    btn.innerHTML = `<span class="spinner"></span>${text || 'Processing...'}`;
  } else {
    btn.disabled = false;
    btn.textContent = btn.dataset.origText || btn.textContent;
  }
}

function activateStep(stepNum) {
  document.querySelectorAll('.step').forEach((s) => {
    const n = parseInt(s.dataset.step);
    s.classList.toggle('active', n === stepNum);
    s.classList.toggle('done', n < stepNum);
  });
}

function showSection(id) {
  $(id).classList.remove('hidden');
}

function updateStatusBadge(statusEl, status) {
  statusEl.textContent = status;
  statusEl.className = 'value badge';
  if (status === 'complete' || status === 'signed') {
    statusEl.classList.add('badge-complete');
  } else if (status === 'expired' || status === 'declined') {
    statusEl.classList.add('badge-expired');
  } else {
    statusEl.classList.add('badge-pending');
  }
}

// ---------- File input ----------
fileInput.addEventListener('change', () => {
  if (fileInput.files.length) {
    fileNameEl.textContent = fileInput.files[0].name;
    fileNameEl.classList.remove('hidden');
    uploadBtn.disabled = false;
  }
});

fileDrop.addEventListener('dragover', (e) => {
  e.preventDefault();
  fileDrop.classList.add('dragover');
});
fileDrop.addEventListener('dragleave', () => fileDrop.classList.remove('dragover'));
fileDrop.addEventListener('drop', (e) => {
  e.preventDefault();
  fileDrop.classList.remove('dragover');
  if (e.dataTransfer.files.length) {
    fileInput.files = e.dataTransfer.files;
    fileInput.dispatchEvent(new Event('change'));
  }
});

// ---------- Upload ----------
uploadForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const file = fileInput.files[0];
  if (!file) return;

  setLoading(uploadBtn, true, 'Uploading...');
  uploadResult.classList.add('hidden');

  try {
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch('/api/upload', { method: 'POST', body: formData });
    const data = await res.json();

    if (!res.ok) throw new Error(data.error?.message || JSON.stringify(data.error) || 'Upload failed');

    uploadedDoc = { id: data.id, name: data.name };
    showResult(uploadResult, `Uploaded successfully! Document ID: ${data.id}`, 'success');

    // Move to step 2
    activateStep(2);
    showSection('#step-send');
  } catch (err) {
    showResult(uploadResult, `Error: ${err.message}`, 'error');
  } finally {
    setLoading(uploadBtn, false);
  }
});

// ---------- Send for signature ----------
sendForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!uploadedDoc) return;

  const signerFirstName = $('#signer-first-name').value.trim();
  const signerLastName = $('#signer-last-name').value.trim();
  const signerEmail = $('#signer-email').value.trim();
  const message = $('#message').value.trim();

  if (!signerFirstName || !signerEmail) return;

  setLoading(sendBtn, true, 'Sending...');
  sendResult.classList.add('hidden');

  try {
    const res = await fetch('/api/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        documentId: uploadedDoc.id,
        documentName: uploadedDoc.name,
        signerEmail,
        signerFirstName,
        signerLastName,
        message: message || undefined,
      }),
    });
    const data = await res.json();

    if (!res.ok) throw new Error(data.error?.message || JSON.stringify(data.error) || 'Send failed');

    envelopeId = data.id;
    signerEmailForUrl = signerEmail;
    showResult(sendResult, `Sent! Envelope ID: ${envelopeId}`, 'success');

    // Move to step 3
    activateStep(3);
    showSection('#step-track');
    $('#display-envelope-id').textContent = envelopeId;
    $('#display-signer').textContent = `${signerFirstName} ${signerLastName} (${signerEmail})`;

    // Show signing URL if returned from server
    if (data.signingUrl) {
      const linkBox = $('#signing-link-box');
      const linkEl = $('#signing-link');
      linkEl.href = data.signingUrl;
      linkEl.textContent = 'Open Signing Page';
      linkBox.classList.remove('hidden');
    } else {
      fetchSigningUrl(envelopeId, signerEmail);
    }

    checkStatus();
    startPolling();
  } catch (err) {
    showResult(sendResult, `Error: ${err.message}`, 'error');
  } finally {
    setLoading(sendBtn, false);
  }
});

// ---------- Signing URL ----------
async function fetchSigningUrl(envId, email) {
  try {
    const res = await fetch(`/api/signing-url/${envId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipientEmail: email }),
    });
    const data = await res.json();
    if (res.ok && data.url) {
      const linkBox = $('#signing-link-box');
      const linkEl = $('#signing-link');
      linkEl.href = data.url;
      linkEl.textContent = 'Open Signing Page';
      linkBox.classList.remove('hidden');
    }
  } catch (err) {
    console.error('Could not fetch signing URL:', err);
  }
}

// ---------- Status checking ----------
async function checkStatus() {
  if (!envelopeId) return;
  trackResult.classList.add('hidden');

  try {
    const res = await fetch(`/api/status/${envelopeId}`);
    const data = await res.json();

    if (!res.ok) throw new Error(data.error?.message || JSON.stringify(data.error) || 'Status check failed');

    const status = data.status || 'unknown';
    updateStatusBadge($('#display-status'), status);

    // Show recipient status
    if (data.recipients && data.recipients.length > 0) {
      const r = data.recipients[0];
      const signerStatus = r.status || 'pending';
      $('#display-signer-status').textContent = signerStatus;
      $('#display-signer').textContent = `${r.first_name || ''} ${r.last_name || ''} (${r.email || ''})`;
    }

    if (status === 'complete') {
      stopPolling();
      downloadBtn.disabled = false;
      showResult(trackResult, 'Document has been signed! You can now download it.', 'success');
      fetchSignedId();
    }
  } catch (err) {
    showResult(trackResult, `Error: ${err.message}`, 'error');
  }
}

async function fetchSignedId() {
  try {
    const res = await fetch(`/api/signed-id/${envelopeId}`);
    const data = await res.json();
    if (res.ok && data.id) {
      signedFileId = data.id;
    }
  } catch (err) {
    console.error('Could not fetch signed file ID:', err);
  }
}

function startPolling() {
  stopPolling();
  pollingInterval = setInterval(checkStatus, 10000); // every 10 seconds
}

function stopPolling() {
  if (pollingInterval) {
    clearInterval(pollingInterval);
    pollingInterval = null;
  }
}

refreshBtn.addEventListener('click', checkStatus);

// ---------- Download ----------
downloadBtn.addEventListener('click', async () => {
  if (!signedFileId) {
    await fetchSignedId();
    if (!signedFileId) {
      showResult(trackResult, 'Signed document ID not available yet. Try refreshing status.', 'error');
      return;
    }
  }

  setLoading(downloadBtn, true, 'Downloading...');
  try {
    const res = await fetch(`/api/download/${signedFileId}`);
    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      throw new Error(errData?.error?.message || 'Download failed');
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'signed-document.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    showResult(trackResult, 'Download started!', 'success');
  } catch (err) {
    showResult(trackResult, `Error: ${err.message}`, 'error');
  } finally {
    setLoading(downloadBtn, false);
  }
});

// ---------- Lookup existing envelope ----------
lookupBtn.addEventListener('click', async () => {
  const id = lookupId.value.trim();
  if (!id) return;

  envelopeId = parseInt(id, 10);
  activateStep(3);
  showSection('#step-track');
  $('#display-envelope-id').textContent = envelopeId;
  await checkStatus();
  startPolling();
});
