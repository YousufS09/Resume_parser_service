const multer = require('multer');
const path = require('path');

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB limit

// Files are kept in memory and saved to the database (resume.file_data),
// so they survive redeploys on hosts with a temporary disk such as Render.
const storage = multer.memoryStorage();

// Only PDF and DOCX can be parsed (mammoth does not read legacy .doc files).
// Both the MIME type and the extension must match, since the MIME type is client-supplied.
const allowedTypes = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const fileFilter = (req, file, cb) => {
  const extension = path.extname(file.originalname || '').toLowerCase();

  if (allowedTypes[extension] && allowedTypes[extension] === file.mimetype) {
    cb(null, true);
    return;
  }

  const error = new Error('Invalid file type. Only PDF and DOCX files are allowed.');
  error.status = 400;
  cb(error, false);
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
});

module.exports = upload;
module.exports.MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_BYTES;
