// Image uploads: saved to public/uploads with random names
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";

export const UPLOAD_DIR = path.resolve("public/uploads");
export const MAX_IMAGES = 5;
export const MAX_IMAGE_MB = 5;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/webp": ".webp"
};

// The first bytes of each allowed format, so a renamed non-image is rejected
const SIGNATURES = {
    ".jpg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
    ".png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ".gif": (b) => b.subarray(0, 4).toString("ascii") === "GIF8",
    ".webp": (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP"
};

const upload = multer({
    storage: multer.diskStorage({
        destination: UPLOAD_DIR,
        filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}${EXTENSIONS[file.mimetype]}`)
    }),
    limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024, files: MAX_IMAGES, fields: 50 },
    fileFilter: (req, file, cb) => {
        if (!file.originalname) return cb(null, false); // no file chosen
        if (EXTENSIONS[file.mimetype]) return cb(null, true);
        const err = new Error("type");
        err.code = "UNSUPPORTED_TYPE";
        cb(err);
    }
}).array("postImages", MAX_IMAGES);

const UPLOAD_ERRORS = {
    LIMIT_FILE_SIZE: `Each image must be ${MAX_IMAGE_MB} MB or smaller.`,
    LIMIT_FILE_COUNT: `You can add up to ${MAX_IMAGES} images.`,
    LIMIT_UNEXPECTED_FILE: `You can add up to ${MAX_IMAGES} images.`,
    UNSUPPORTED_TYPE: "Images must be JPG, PNG, GIF or WebP files.",
    INVALID_IMAGE: "One of the files isn't a valid image."
};

function hasValidSignature(file) {
    const fd = fs.openSync(file.path, "r");
    try {
        const header = Buffer.alloc(12);
        fs.readSync(fd, header, 0, 12, 0);
        return SIGNATURES[path.extname(file.filename)]?.(header) ?? false;
    } finally {
        fs.closeSync(fd);
    }
}

export function removeImageFiles(filenames) {
    for (const name of filenames) {
        // basename() guards against paths like "../index.js"
        fs.rm(path.join(UPLOAD_DIR, path.basename(name)), { force: true }, () => {});
    }
}

// Middleware: parses the multipart form. Instead of failing the request,
// problems are put on req.uploadError so the route can show them on the form.
export function handleUpload(req, res, next) {
    upload(req, res, (err) => {
        req.files = req.files || [];
        req.body = req.body || {};
        if (err) {
            req.uploadError = UPLOAD_ERRORS[err.code] || "Your images couldn't be uploaded. Please try again.";
            removeImageFiles(req.files.map((f) => f.filename));
            req.files = [];
            return next();
        }
        // Check each file really is an image (empty files fail this too)
        if (req.files.some((f) => !hasValidSignature(f))) {
            req.uploadError = UPLOAD_ERRORS.INVALID_IMAGE;
            removeImageFiles(req.files.map((f) => f.filename));
            req.files = [];
        }
        next();
    });
}
