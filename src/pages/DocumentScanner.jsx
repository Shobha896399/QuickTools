import { useState, useRef, useEffect } from 'react';
import './DocumentScanner.css';
import { PDFDocument } from 'pdf-lib';
import cvModule from '@techstark/opencv-js';
import { Helmet } from 'react-helmet-async';

// Detect the area containing written or printed content
const findContentBounds = (imageData, width, height) => {
    const pixels = imageData.data;

    const rowCounts = new Array(height).fill(0);
    const columnCounts = new Array(width).fill(0);

    // Detect bright paper pixels
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const index = (y * width + x) * 4;

            const r = pixels[index];
            const g = pixels[index + 1];
            const b = pixels[index + 2];

            const brightness =
                0.299 * r + 0.587 * g + 0.114 * b;

            const isPaper =
                brightness > 175 &&
                r > 150 &&
                g > 150 &&
                b > 150;

            if (isPaper) {
                rowCounts[y]++;
                columnCounts[x]++;
            }
        }
    }

    // A row/column must contain enough bright pixels
    const rowThreshold = width * 0.35;
    const columnThreshold = height * 0.35;

    let top = -1;
    let bottom = -1;
    let left = -1;
    let right = -1;

    for (let y = 0; y < height; y++) {
        if (rowCounts[y] >= rowThreshold) {
            if (top === -1) top = y;
            bottom = y;
        }
    }

    for (let x = 0; x < width; x++) {
        if (columnCounts[x] >= columnThreshold) {
            if (left === -1) left = x;
            right = x;
        }
    }

    if (
        top === -1 ||
        left === -1 ||
        bottom <= top ||
        right <= left
    ) {
        return null;
    }

    const paddingX = Math.round((right - left) * 0.02);
    const paddingY = Math.round((bottom - top) * 0.02);

    left = Math.max(0, left - paddingX);
    top = Math.max(0, top - paddingY);
    right = Math.min(width - 1, right + paddingX);
    bottom = Math.min(height - 1, bottom + paddingY);

    return {
        left,
        top,
        width: right - left + 1,
        height: bottom - top + 1,
    };
};
const detectLiveCrop = (video, canvas, cv) => {
    if (!video || video.readyState < 2 || !cv?.Mat) return null;

    const width = 480;
    const height = 360;

    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');
    context.drawImage(video, 0, 0, width, height);

    let src, gray, blurred, edges, binary, combined;
    let closed, hierarchy, contours, kernel;

    try {
        src = cv.imread(canvas);
        gray = new cv.Mat();
        blurred = new cv.Mat();
        edges = new cv.Mat();
        binary = new cv.Mat();
        combined = new cv.Mat();
        closed = new cv.Mat();
        hierarchy = new cv.Mat();
        contours = new cv.MatVector();

        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

        cv.GaussianBlur(
            gray,
            blurred,
            new cv.Size(3, 3),
            0
        );

        // Detect edges in text, photos, logos and symbols
        cv.Canny(blurred, edges, 35, 110);

        // Detect dark and light details on different backgrounds
        cv.adaptiveThreshold(
            blurred,
            binary,
            255,
            cv.ADAPTIVE_THRESH_GAUSSIAN_C,
            cv.THRESH_BINARY_INV,
            31,
            10
        );

        // Combine both detection methods
        cv.bitwise_or(binary, edges, combined);

        // Join nearby text and image details
        kernel = cv.Mat.ones(9, 9, cv.CV_8U);

        cv.morphologyEx(
            combined,
            closed,
            cv.MORPH_CLOSE,
            kernel
        );

        cv.findContours(
            closed,
            contours,
            hierarchy,
            cv.RETR_EXTERNAL,
            cv.CHAIN_APPROX_SIMPLE
        );

        let minX = width;
        let minY = height;
        let maxX = 0;
        let maxY = 0;
        let found = false;

        for (let i = 0; i < contours.size(); i++) {
            const contour = contours.get(i);

            try {
                const area = cv.contourArea(contour);

                if (area < 20) continue;

                const rect = cv.boundingRect(contour);

                if (rect.width < 3 || rect.height < 3) continue;

                minX = Math.min(minX, rect.x);
                minY = Math.min(minY, rect.y);
                maxX = Math.max(maxX, rect.x + rect.width);
                maxY = Math.max(maxY, rect.y + rect.height);

                found = true;
            } finally {
                contour.delete();
            }
        }

        if (!found) return null;

        const padding = 8;

        minX = Math.max(0, minX - padding);
        minY = Math.max(0, minY - padding);
        maxX = Math.min(width, maxX + padding);
        maxY = Math.min(height, maxY + padding);

        const detectedWidth = maxX - minX;
        const detectedHeight = maxY - minY;

        // Ignore detection covering almost the entire camera frame
        if (
            detectedWidth * detectedHeight >
            width * height * 0.92
        ) {
            return null;
        }

        return {
            x: (minX / width) * 100,
            y: (minY / height) * 100,
            width: (detectedWidth / width) * 100,
            height: (detectedHeight / height) * 100
        };

    } catch (error) {
        console.error('OpenCV detection error:', error);
        return null;

    } finally {
        if (src) src.delete();
        if (gray) gray.delete();
        if (blurred) blurred.delete();
        if (edges) edges.delete();
        if (binary) binary.delete();
        if (combined) combined.delete();
        if (closed) closed.delete();
        if (hierarchy) hierarchy.delete();
        if (contours) contours.delete();
        if (kernel) kernel.delete();
    }
};
// Crop and enhance the image
const processDocumentImage = async (file, cropToContent = true) => {
    const bitmap = await createImageBitmap(file);

    try {
        // Preserve more original resolution
        const maxSize = 2400;

        const scale = Math.min(
            1,
            maxSize / Math.max(bitmap.width, bitmap.height)
        );

        const canvas = document.createElement('canvas');

        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));

        const context = canvas.getContext('2d', {
            willReadFrequently: true,
        });

        if (!context) {
            throw new Error('Canvas could not be created.');
        }

        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);

        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

        let bounds = {
            left: 0,
            top: 0,
            width: canvas.width,
            height: canvas.height,
        };

        if (cropToContent) {
            const imageData = context.getImageData(
                0, 0, canvas.width, canvas.height
            );

            bounds = findContentBounds(
                imageData,
                canvas.width,
                canvas.height
            );
            if (!bounds) {
                bounds = {
                    left: 0,
                    top: 0,
                    width: canvas.width,
                    height: canvas.height,
                };
            }
        }

        const croppedCanvas = document.createElement('canvas');

        croppedCanvas.width = bounds.width;
        croppedCanvas.height = bounds.height;

        const croppedContext = croppedCanvas.getContext('2d', {
            willReadFrequently: true,
        });

        if (!croppedContext) {
            throw new Error('Image crop failed.');
        }

        croppedContext.fillStyle = '#ffffff';
        croppedContext.fillRect(
            0, 0, croppedCanvas.width, croppedCanvas.height
        );

        croppedContext.drawImage(
            canvas,
            bounds.left,
            bounds.top,
            bounds.width,
            bounds.height,
            0,
            0,
            bounds.width,
            bounds.height
        );

        // Gentle grayscale enhancement
        const imageData = croppedContext.getImageData(
            0, 0,
            croppedCanvas.width,
            croppedCanvas.height
        );

        const data = imageData.data;

        for (let i = 0; i < data.length; i += 4) {
            const brightness =
                0.299 * data[i] +
                0.587 * data[i + 1] +
                0.114 * data[i + 2];

            let enhanced = Math.round(
                (brightness - 25) * 1.08
            );

            enhanced = Math.max(0, Math.min(255, enhanced));

            if (brightness >= 235) {
                enhanced = 255;
            }

            data[i] = enhanced;
            data[i + 1] = enhanced;
            data[i + 2] = enhanced;
            data[i + 3] = 255;
        }

        croppedContext.putImageData(imageData, 0, 0);

        const blob = await new Promise((resolve, reject) => {
            croppedCanvas.toBlob(
                result => {
                    if (result) resolve(result);
                    else reject(new Error('Image processing failed.'));
                },
                'image/jpeg',
                0.96
            );
        });

        return new File(
            [blob],
            file.name.replace(/\.[^/.]+$/, '') + '.jpg',
            { type: 'image/jpeg' }
        );

    } finally {
        bitmap.close();
    }
};
let openCVReadyPromise = null;

const waitForOpenCV = () => {
    if (!openCVReadyPromise) {
        openCVReadyPromise = (async () => {
            if (cvModule instanceof Promise) {
                return await cvModule;
            }

            if (cvModule.Mat) {
                return cvModule;
            }

            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => {
                    reject(new Error('OpenCV loading timed out.'));
                }, 30000);

                cvModule.onRuntimeInitialized = () => {
                    clearTimeout(timeout);
                    resolve();
                };
            });

            return cvModule;
        })();
    }

    return openCVReadyPromise;
};
function DocumentScanner() {
    const [images, setImages] = useState([]);
    const [imagePreviews, setImagePreviews] = useState([]);

    const [cameraOpen, setCameraOpen] = useState(false);
    const [cameraError, setCameraError] = useState('');
    const [videoSize, setVideoSize] = useState(null);
    const [debugInfo, setDebugInfo] = useState('Camera waiting...');

    const [crop, setCrop] = useState({
        x: 10,
        y: 10,
        width: 80,
        height: 80,
    });

    const videoRef = useRef(null);
    const stageRef = useRef(null);
    const streamRef = useRef(null);
    const dragRef = useRef(null);
    const detectionCanvasRef = useRef(null);
    const manualCropRef = useRef(false);

    // Open live camera
    useEffect(() => {
        if (!cameraOpen) return;

        let active = true;

        const startCamera = async () => {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: {
                        facingMode: { ideal: 'environment' },
                    },
                    audio: false,
                });

                if (!active) {
                    stream.getTracks().forEach(track => track.stop());
                    return;
                }

                streamRef.current = stream;
                videoRef.current.srcObject = stream;
                await videoRef.current.play();

            } catch (error) {
                console.error(error);
                setCameraError(
                    'Camera could not open. Please allow camera permission and try again.'
                );
            }
        };

        startCamera();

        return () => {
            active = false;

            if (streamRef.current) {
                streamRef.current.getTracks().forEach(track => track.stop());
                streamRef.current = null;
            }
        };
    }, [cameraOpen]);
    useEffect(() => {
        if (!cameraOpen || !videoSize) return;

        let interval;
        let cancelled = false;
        let cv;

        const scanFrame = () => {
            const video = videoRef.current;

            setDebugInfo(
                `Video: ${video?.videoWidth} × ${video?.videoHeight}
                Ready: ${video?.readyState}
                Manual: ${manualCropRef.current}`
            );

            if (
                !video ||
                video.readyState < 2 ||
                manualCropRef.current
            ) {
                return;
            }

            if (!detectionCanvasRef.current) {
                detectionCanvasRef.current =
                    document.createElement('canvas');
            }

            const detected = detectLiveCrop(
                video,
                detectionCanvasRef.current,
                cv
            );

            console.log('OpenCV detected crop:', detected);

            if (!detected) return;

            setCrop(previous => ({
                x: previous.x * 0.35 + detected.x * 0.65,
                y: previous.y * 0.35 + detected.y * 0.65,
                width: previous.width * 0.35 + detected.width * 0.65,
                height: previous.height * 0.35 + detected.height * 0.65,
            }));
        };

        const startDetection = async () => {
            try {
                console.log('Waiting for OpenCV...');
                console.log('OpenCV module:', cvModule);
                cv = await waitForOpenCV();
                console.log('OpenCV module loaded:', cv);

                if (cancelled) return;

                if (!cv || !cv.Mat) {
                    throw new Error('OpenCV is not ready.');
                }

                console.log('OpenCV is ready!');

                interval = setInterval(scanFrame, 250);

            } catch (error) {
                console.error('OpenCV loading failed:', error);
                setDebugInfo('OpenCV error: ' + error.message);
            }
        };

        startDetection();

        return () => {
            cancelled = true;
            clearInterval(interval);
        };

    }, [cameraOpen, videoSize]);
    const closeCamera = () => {
        setCameraOpen(false);
        setVideoSize(null);
        setCameraError('');
        dragRef.current = null;
    };

    const handleVideoReady = () => {
        console.log('Video metadata loaded, setting video size...');
        const video = videoRef.current;

        if (video) {
            setVideoSize({
                width: video.videoWidth,
                height: video.videoHeight,
            });
        }
    };

    // Add processed images
    const addFiles = async (selectedFiles, cropToContent = true) => {
        if (!selectedFiles.length) return;

        try {
            const optimizedFiles = [];

            for (const file of selectedFiles) {
                const optimizedFile = await processDocumentImage(
                    file,
                    cropToContent
                );
                optimizedFiles.push(optimizedFile);
            }

            setImages(prev => [...prev, ...optimizedFiles]);

            setImagePreviews(prev => [
                ...prev,
                ...optimizedFiles.map(file => URL.createObjectURL(file)),
            ]);

        } catch (error) {
            console.error(error);
            alert('Image could not be processed. Please try another image.');
        }
    };

    const handleImageUpload = async (event) => {
        const files = Array.from(event.target.files);
        await addFiles(files);
        event.target.value = '';
    };

    // Move and resize crop box
    const startCropDrag = (event) => {
        event.preventDefault();
        event.stopPropagation();

        const handle = event.target.dataset.handle || 'move';

        manualCropRef.current = true;
        dragRef.current = {
            mode: handle,
            startX: event.clientX,
            startY: event.clientY,
            initial: { ...crop },
        };

        stageRef.current.setPointerCapture(event.pointerId);
    };

    const moveCrop = (event) => {
        if (!dragRef.current || !stageRef.current) return;

        const rect = stageRef.current.getBoundingClientRect();
        const drag = dragRef.current;

        const dx = ((event.clientX - drag.startX) / rect.width) * 100;
        const dy = ((event.clientY - drag.startY) / rect.height) * 100;

        const initial = drag.initial;
        const minSize = 15;

        let next = { ...initial };

        if (drag.mode === 'move') {
            next.x = Math.max(0, Math.min(100 - initial.width, initial.x + dx));
            next.y = Math.max(0, Math.min(100 - initial.height, initial.y + dy));
        } else {
            if (drag.mode.includes('left')) {
                const newX = Math.max(0, Math.min(initial.x + initial.width - minSize, initial.x + dx));
                next.width = initial.width + initial.x - newX;
                next.x = newX;
            }

            if (drag.mode.includes('right')) {
                next.width = Math.max(minSize, Math.min(100 - initial.x, initial.width + dx));
            }

            if (drag.mode.includes('top')) {
                const newY = Math.max(0, Math.min(initial.y + initial.height - minSize, initial.y + dy));
                next.height = initial.height + initial.y - newY;
                next.y = newY;
            }

            if (drag.mode.includes('bottom')) {
                next.height = Math.max(minSize, Math.min(100 - initial.y, initial.height + dy));
            }
        }

        setCrop(next);
    };

    const stopCropDrag = () => {
        dragRef.current = null;
    };

    // Capture only selected crop area
    const capturePhoto = async () => {
        const video = videoRef.current;

        if (!video || !video.videoWidth || !stageRef.current) return;

        const canvas = document.createElement('canvas');

        const sourceX = Math.round(video.videoWidth * crop.x / 100);
        const sourceY = Math.round(video.videoHeight * crop.y / 100);
        const sourceWidth = Math.round(video.videoWidth * crop.width / 100);
        const sourceHeight = Math.round(video.videoHeight * crop.height / 100);

        canvas.width = sourceWidth;
        canvas.height = sourceHeight;

        const context = canvas.getContext('2d');

        if (!context) return;

        context.drawImage(
            video,
            sourceX,
            sourceY,
            sourceWidth,
            sourceHeight,
            0,
            0,
            sourceWidth,
            sourceHeight
        );

        canvas.toBlob(async (blob) => {
            if (!blob) {
                alert('Photo capture failed. Please try again.');
                return;
            }

            const file = new File(
                [blob],
                `QuickTools-Scan-${Date.now()}.jpg`,
                { type: 'image/jpeg' }
            );

            await addFiles([file], false);
            closeCamera();

        }, 'image/jpeg', 0.95);
    };

    const moveImage = (index, direction) => {
        const newImages = [...images];
        const newPreviews = [...imagePreviews];
        const newIndex = index + direction;

        if (newIndex < 0 || newIndex >= images.length) return;

        [newImages[index], newImages[newIndex]] =
            [newImages[newIndex], newImages[index]];

        [newPreviews[index], newPreviews[newIndex]] =
            [newPreviews[newIndex], newPreviews[index]];

        setImages(newImages);
        setImagePreviews(newPreviews);
    };

    const removeImage = (index) => {
        URL.revokeObjectURL(imagePreviews[index]);

        setImages(prev => prev.filter((_, i) => i !== index));
        setImagePreviews(prev => prev.filter((_, i) => i !== index));
    };

    const convertToPdf = async () => {
        if (!images.length) {
            alert('Please select at least one image!');
            return;
        }

        try {
            const pdfDoc = await PDFDocument.create();

            for (const image of images) {
                const imageBytes = await image.arrayBuffer();
                const pdfImage = await pdfDoc.embedJpg(imageBytes);

                const isLandscape = pdfImage.width > pdfImage.height;
                const pageWidth = isLandscape ? 842 : 595;
                const pageHeight = isLandscape ? 595 : 842;
                const margin = 30;

                const scale = Math.min(
                    (pageWidth - margin * 2) / pdfImage.width,
                    (pageHeight - margin * 2) / pdfImage.height
                );

                const imageWidth = pdfImage.width * scale;
                const imageHeight = pdfImage.height * scale;

                const page = pdfDoc.addPage([pageWidth, pageHeight]);

                page.drawImage(pdfImage, {
                    x: (pageWidth - imageWidth) / 2,
                    y: (pageHeight - imageHeight) / 2,
                    width: imageWidth,
                    height: imageHeight,
                });
            }

            const pdfBytes = await pdfDoc.save();
            const blob = new Blob([pdfBytes], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);

            const link = document.createElement('a');
            link.href = url;
            link.download = 'QuickTools-Scanned-Document.pdf';
            link.click();

            imagePreviews.forEach(URL.revokeObjectURL);

            setImages([]);
            setImagePreviews([]);

            setTimeout(() => URL.revokeObjectURL(url), 1000);

        } catch (error) {
            console.error(error);
            alert('Something went wrong while creating PDF.');
        }
    };

    return (
    <>
            <Helmet>
                <title>Document Scanner - Scan Documents to PDF Online | QuickTools</title>
                <meta
                    name="description"
                    content="Scan documents using your camera or upload images with QuickTools. Crop, enhance and combine scanned pages into a PDF easily."
                />
            </Helmet>
            <div className="document-scanner-page">
                <h1>Document Scanner</h1>
                <p>Scan your documents and convert them into PDF.</p>

                <div className="scanner-upload-box">
                    <div className="scanner-icon">📷</div>

                    <h2>Scan Your Documents</h2>
                    <p>Take a photo or select images from your device.</p>

                    <input
                        type="file"
                        accept="image/*"
                        id="camera-upload"
                        hidden
                        onChange={handleImageUpload}
                    />

                    <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        id="gallery-upload"
                        hidden
                        onChange={handleImageUpload}
                    />

                    <button
                        type="button"
                        className="scanner-button"
                        onClick={() => {
                            setCameraError('');
                            setCrop({ x: 10, y: 10, width: 80, height: 80 });
                            manualCropRef.current = false;
                            setCameraOpen(true);
                        }}
                    >
                        📸 Open Camera
                    </button>

                    <label htmlFor="gallery-upload" className="scanner-button">
                        🖼️ Choose from Gallery
                    </label>

                    <p className="scanner-count">
                        {images.length} images selected
                    </p>

                    {images.length > 0 && (
                        <button
                            type="button"
                            className="scanner-convert-btn"
                            onClick={convertToPdf}
                        >
                            📄 Convert to PDF
                        </button>
                    )}

                    {images.length > 0 && (
                        <div className="scanner-file-list">
                            {images.map((image, index) => (
                                <div className="scanner-preview-item" key={`${image.name}-${index}`}>
                                    <img
                                        src={imagePreviews[index]}
                                        alt={image.name}
                                        className="scanner-preview-image"
                                    />

                                    <p>📄 {image.name}</p>

                                    <div className="scanner-reorder-buttons">
                                        <button
                                            type="button"
                                            onClick={() => moveImage(index, -1)}
                                            disabled={index === 0}
                                        >
                                            ↑
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => moveImage(index, 1)}
                                            disabled={index === images.length - 1}
                                        >
                                            ↓
                                        </button>
                                    </div>

                                    <button
                                        type="button"
                                        className="scanner-remove-btn"
                                        onClick={() => removeImage(index)}
                                    >
                                        ×
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {cameraOpen && (
                    <div className="scanner-camera-modal">
                        <div className="scanner-camera-content">
                            <h2>Adjust Crop Area</h2>
                            <p>Drag the box or its corners around your document.</p>

                            {cameraError ? (
                                <p className="scanner-camera-error">{cameraError}</p>
                            ) : (
                                <div
                                    ref={stageRef}
                                    className="scanner-camera-stage"
                                    onPointerMove={moveCrop}
                                    onPointerUp={stopCropDrag}
                                    onPointerCancel={stopCropDrag}
                                    style={{
                                        aspectRatio: videoSize
                                            ? `${videoSize.width} / ${videoSize.height}`
                                            : '3 / 4',
                                    }}
                                >
                                    <video
                                        ref={videoRef}
                                        autoPlay
                                        playsInline
                                        muted
                                        onLoadedMetadata={handleVideoReady}
                                    />
                                    <p style={{
                                        color: 'white',
                                        fontSize: '12px',
                                        textAlign: 'center'
                                    }}>
                                        {debugInfo}
                                    </p>

                                    {videoSize && (
                                        <div
                                            className="scanner-crop-box"
                                            style={{
                                                left: `${crop.x}%`,
                                                top: `${crop.y}%`,
                                                width: `${crop.width}%`,
                                                height: `${crop.height}%`,
                                            }}
                                            onPointerDown={startCropDrag}
                                            onPointerMove={moveCrop}
                                            onPointerUp={stopCropDrag}
                                            onPointerCancel={stopCropDrag}
                                        >
                                            <span className="crop-instruction">
                                                Crop area
                                            </span>

                                            {['top-left', 'top-right', 'bottom-left', 'bottom-right'].map(handle => (
                                                <span
                                                    key={handle}
                                                    data-handle={handle}
                                                    className={`crop-handle ${handle}`}
                                                    onPointerDown={startCropDrag}
                                                />
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="scanner-camera-actions">
                                <button
                                    type="button"
                                    className="scanner-cancel-btn"
                                    onClick={closeCamera}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="button"
                                    className="scanner-capture-btn"
                                    onClick={capturePhoto}
                                    disabled={!videoSize || !!cameraError}
                                >
                                    📸 Capture Photo
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </>
            );
}

            export default DocumentScanner;