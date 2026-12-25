const fs = require('fs');
const { google } = require('googleapis');

function getDriveClient() {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !process.env.GOOGLE_PRIVATE_KEY) {
    return null;
  }
  const auth = new google.auth.JWT(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    null,
    process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    ['https://www.googleapis.com/auth/drive']
  );
  return google.drive({ version: 'v3', auth });
}

// Upload audio from mobile phone directly to Google Drive folder
async function uploadAudioToDrive(localFilePath, originalName, mimeType) {
  const drive = getDriveClient();
  if (!drive || !process.env.GOOGLE_DRIVE_AUDIO_FOLDER_ID) {
    return null;
  }
  const res = await drive.files.create({
    requestBody: {
      name: originalName,
      parents: [process.env.GOOGLE_DRIVE_AUDIO_FOLDER_ID]
    },
    media: {
      mimeType: mimeType || 'audio/mpeg',
      body: fs.createReadStream(localFilePath)
    },
    fields: 'id, name, mimeType, size'
  });
  return res.data;
}

// Stream audio directly from Google Drive inside the website player (NEVER opens Drive!)
async function streamDriveAudio(req, res) {
  const { fileId } = req.params;
  if (!/^[a-zA-Z0-9_-]{15,}$/.test(fileId)) {
    return res.status(400).json({ error: 'ID de arquivo do Google Drive inválido.' });
  }

  const drive = getDriveClient();
  const range = req.headers.range;

  try {
    if (drive) {
      const meta = await drive.files.get({ fileId, fields: 'size, mimeType, name' });
      const fileSize = Number(meta.data.size || 0);
      const mimeType = meta.data.mimeType || 'audio/mpeg';

      if (range && fileSize > 0) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 1024 * 1024 * 2, fileSize - 1);
        const chunkSize = end - start + 1;

        const streamRes = await drive.files.get(
          { fileId, alt: 'media' },
          { responseType: 'stream', headers: { Range: `bytes=${start}-${end}` } }
        );

        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': mimeType,
          'Content-Disposition': 'inline',
          'Cache-Control': 'public, max-age=3600'
        });
        return streamRes.data.pipe(res);
      }

      const streamRes = await drive.files.get({ fileId, alt: 'media' }, { responseType: 'stream' });
      res.writeHead(200, {
        'Content-Type': mimeType,
        'Accept-Ranges': 'bytes',
        'Content-Disposition': 'inline',
        ...(fileSize ? { 'Content-Length': fileSize } : {})
      });
      return streamRes.data.pipe(res);
    }

    // Fallback: proxy public shared Google Drive link directly without exposing or opening Drive
    const publicUrl = `https://docs.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
    const upstream = await fetch(publicUrl, {
      headers: range ? { Range: range } : {}
    });
    if (!upstream.ok && upstream.status !== 206) {
      return res.status(502).json({ error: 'Não foi possível transmitir o áudio do Google Drive.' });
    }

    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'audio/mpeg');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Disposition', 'inline');
    if (upstream.headers.get('content-range')) res.setHeader('Content-Range', upstream.headers.get('content-range'));
    if (upstream.headers.get('content-length')) res.setHeader('Content-Length', upstream.headers.get('content-length'));

    const { Readable } = require('stream');
    return Readable.fromWeb(upstream.body).pipe(res);
  } catch (err) {
    console.error('[DRIVE STREAM ERROR]', err.message);
    return res.status(500).json({ error: 'Erro ao transmitir áudio do Google Drive.' });
  }
}

module.exports = { uploadAudioToDrive, streamDriveAudio };
