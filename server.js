require('dotenv').config();
const express = require('express');
const multer = require('multer');
const axios = require('axios');
const cors = require('cors');
const path = require('path');
const FormData = require('form-data');

const app = express();
const PORT = process.env.PORT || 3000;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

app.set('trust proxy', true);
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const SIGNEASY_API = 'https://api.signeasy.com/v3';
const SIGNEASY_AUTH = 'https://auth.signeasy.com/oauth/token';

// ---------- Token management ----------

let cachedToken = null;
let tokenExpiry = 0;

async function getAccessToken() {
  if (cachedToken && Date.now() < tokenExpiry) {
    return cachedToken;
  }

  const { CLIENT_ID, CLIENT_SECRET, ACCESS_TOKEN } = process.env;

  // If a static access token is provided, use it directly (sandbox)
  if (ACCESS_TOKEN) {
    cachedToken = ACCESS_TOKEN;
    tokenExpiry = Date.now() + 29 * 24 * 60 * 60 * 1000; // assume 29 days
    return cachedToken;
  }

  if (!CLIENT_ID || !CLIENT_SECRET) {
    throw new Error('Missing CLIENT_ID / CLIENT_SECRET in .env');
  }

  const res = await axios.post(SIGNEASY_AUTH, {
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    audience: 'https://api-ext.signeasy.com/',
    grant_type: 'client_credentials',
  });

  cachedToken = res.data.access_token;
  tokenExpiry = Date.now() + (res.data.expires_in - 60) * 1000;
  return cachedToken;
}

function apiHeaders(token) {
  return { Authorization: `Bearer ${token}` };
}

// ---------- Routes ----------

// 1. Upload a document
app.post('/api/upload', upload.single('file'), async (req, res) => {
  try {
    const token = await getAccessToken();
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'No file provided' });

    const form = new FormData();
    form.append('file', file.buffer, { filename: file.originalname, contentType: file.mimetype });
    form.append('name', file.originalname);
    form.append('rename_if_exists', 'true');

    const response = await axios.post(`${SIGNEASY_API}/original/`, form, {
      headers: { ...apiHeaders(token), ...form.getHeaders() },
    });

    res.json(response.data);
  } catch (err) {
    console.error('Upload error:', err.response?.data || err.message);
    res.status(err.response?.status || 500).json({ error: err.response?.data || err.message });
  }
});

// 2. Send for signature (create envelope)
app.post('/api/send', async (req, res) => {
  try {
    const token = await getAccessToken();
    const { documentId, documentName, signerEmail, signerFirstName, signerLastName, message } = req.body;

    const payload = {
      embedded_signing: true,
      is_ordered: false,
      message: message || 'Please sign this document.',
      sources: [
        {
          id: documentId,
          type: 'original',
          source_id: 1,
          name: documentName || 'Document',
        },
      ],
      recipients: [
        {
          email: signerEmail,
          first_name: signerFirstName,
          last_name: signerLastName || '',
          recipient_id: 1,
        },
      ],
      fields_payload: [
        {
          recipient_id: 1,
          source_id: 1,
          type: 'signature',
          required: true,
          page_number: '1',
          position: {
            mode: 'fixed',
            x: 100,
            y: 30,
            height: 50,
            width: 200,
          },
        },
        {
          recipient_id: 1,
          source_id: 1,
          type: 'date',
          required: true,
          page_number: '1',
          position: {
            mode: 'fixed',
            x: 350,
            y: 30,
            height: 30,
            width: 150,
          },
        },
      ],
    };

    const response = await axios.post(`${SIGNEASY_API}/rs/envelope/`, payload, {
      headers: { ...apiHeaders(token), 'Content-Type': 'application/json' },
    });

    const envelopeId = response.data.id;

    // Automatically fetch the signing URL for embedded envelopes
    let signingUrl = null;
    try {
      const signingRes = await axios.post(
        `${SIGNEASY_API}/rs/embedded/${envelopeId}/signing/url`,
        {
          recipient_email: signerEmail,
          redirect_url: `${req.protocol}://${req.get('host')}`,
        },
        { headers: { ...apiHeaders(token), 'Content-Type': 'application/json' } }
      );
      signingUrl = signingRes.data.url;
    } catch (urlErr) {
      console.error('Signing URL fetch failed:', urlErr.response?.data || urlErr.message);
    }

    res.json({ ...response.data, signingUrl });
  } catch (err) {
    console.error('Send error:', err.response?.data || err.message);
    res.status(err.response?.status || 500).json({ error: err.response?.data || err.message });
  }
});

// 3. Check envelope status
app.get('/api/status/:envelopeId', async (req, res) => {
  try {
    const token = await getAccessToken();
    const response = await axios.get(`${SIGNEASY_API}/rs/envelope/${req.params.envelopeId}`, {
      headers: apiHeaders(token),
    });
    res.json(response.data);
  } catch (err) {
    console.error('Status error:', err.response?.data || err.message);
    res.status(err.response?.status || 500).json({ error: err.response?.data || err.message });
  }
});

// 4. Get embedded signing URL
app.post('/api/signing-url/:envelopeId', async (req, res) => {
  try {
    const token = await getAccessToken();
    const { recipientEmail } = req.body;

    const response = await axios.post(
      `${SIGNEASY_API}/rs/embedded/${req.params.envelopeId}/signing/url`,
      {
        recipient_email: recipientEmail,
        redirect_url: `${req.protocol}://${req.get('host')}`,
      },
      { headers: { ...apiHeaders(token), 'Content-Type': 'application/json' } }
    );

    res.json(response.data);
  } catch (err) {
    console.error('Signing URL error:', err.response?.data || err.message);
    res.status(err.response?.status || 500).json({ error: err.response?.data || err.message });
  }
});

// 5. Get signed file ID from pending envelope ID
app.get('/api/signed-id/:envelopeId', async (req, res) => {
  try {
    const token = await getAccessToken();
    const response = await axios.get(
      `${SIGNEASY_API}/rs/envelope/signed/pending/${req.params.envelopeId}`,
      { headers: apiHeaders(token) }
    );
    res.json(response.data);
  } catch (err) {
    console.error('Signed ID error:', err.response?.data || err.message);
    res.status(err.response?.status || 500).json({ error: err.response?.data || err.message });
  }
});

// 5. Download signed document
app.get('/api/download/:signedId', async (req, res) => {
  try {
    const token = await getAccessToken();
    const response = await axios.get(
      `${SIGNEASY_API}/signed/${req.params.signedId}/download`,
      {
        headers: apiHeaders(token),
        params: { type: 'merged', include_certificate: true },
        responseType: 'arraybuffer',
      }
    );

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="signed-document.pdf"`,
    });
    res.send(Buffer.from(response.data));
  } catch (err) {
    console.error('Download error:', err.response?.data || err.message);
    res.status(err.response?.status || 500).json({ error: err.response?.data || err.message });
  }
});

// Fallback to SPA
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
