import { useState , useRef , useEffect} from 'react';
import './DocumentScanner.css';
import { PDFDocument } from 'pdf-lib';

// Detect the area containing written or printed content
const findContentBounds = (imageData, width, height) => {
    const pixels = imageData.data;

    const rowCounts = new Array(height).fill(0);
    const columnCounts = new Array(width).fill(0);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const index = (y * width + x) * 4;

            const brightness =
                0.299 * pixels[index] +
                0.587 * pixels[index + 1] +
                0.114 * pixels[index + 2];

            if (brightness < 190) {
                rowCounts[y]++;
                columnCounts[x]++;
            }
        }
    }

    const rowThreshold = Math.max(2, width * 0.001);
    const columnThreshold = Math.max(2, height * 0.001);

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

    if (top === -1 || left === -1 || bottom < top || right < left) {
        return { left: 0, top: 0, width, height };
    }

    const paddingX = Math.max(
        18,
        Math.round((right - left + 1) * 0.04)
    );

    const paddingY = Math.max(
        18,
        Math.round((bottom - top + 1) * 0.04)
    );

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

// Crop and enhance the image
const processDocumentImage = async (file) => {
    const bitmap = await createImageBitmap(file);

    try {
        const maxSize = 1600;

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

        context.drawImage(
            bitmap,
            0,
            0,
            canvas.width,
            canvas.height
        );

        const imageData = context.getImageData(
            0,
            0,
            canvas.width,
            canvas.height
        );

        const bounds = findContentBounds(
            imageData,
            canvas.width,
            canvas.height
        );

        // Crop only the detected content area
        const croppedCanvas = document.createElement('canvas');

        croppedCanvas.width = bounds.width;
        croppedCanvas.height = bounds.height;

        const croppedContext = croppedCanvas.getContext('2d', {
            willReadFrequently: true,
        });

        if (!croppedContext) {
            throw new Error('Image crop failed.');
        }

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

        // Make the background white and text clearer
        const croppedData = croppedContext.getImageData(
            0,
            0,
            croppedCanvas.width,
            croppedCanvas.height
        );

        const data = croppedData.data;

        for (let i = 0; i < data.length; i += 4) {
            const brightness =
                0.299 * data[i] +
                0.587 * data[i + 1] +
                0.114 * data[i + 2];

            let enhanced;

            if (brightness >= 225) {
                enhanced = 255;
            } else if (brightness <= 55) {
                enhanced = 0;
            } else {
                enhanced = Math.round(
                    ((brightness - 55) / 170) * 255
                );
            }

            data[i] = enhanced;
            data[i + 1] = enhanced;
            data[i + 2] = enhanced;
            data[i + 3] = 255;
        }

        croppedContext.putImageData(croppedData, 0, 0);

        const blob = await new Promise((resolve, reject) => {
            croppedCanvas.toBlob(
                (result) => {
                    if (result) {
                        resolve(result);
                    } else {
                        reject(new Error('Image processing failed.'));
                    }
                },
                'image/jpeg',
                0.9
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

function DocumentScanner() {
    const [images, setImages] = useState([]);
    const [imagePreviews, setImagePreviews] = useState([]);

    const [cameraOpen, setCameraOpen] = useState(false);
    const [cameraError, setCameraError] = useState('');
    const [videoSize, setVideoSize] = useState(null);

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

    const closeCamera = () => {
        setCameraOpen(false);
        setVideoSize(null);
        setCameraError('');
        dragRef.current = null;
    };

    const handleVideoReady = () => {
        const video = videoRef.current;

        if (video) {
            setVideoSize({
                width: video.videoWidth,
                height: video.videoHeight,
            });
        }
    };

    // Add processed images
    const addFiles = async (selectedFiles) => {
        if (!selectedFiles.length) return;

        try {
            const optimizedFiles = [];

            for (const file of selectedFiles) {
                const optimizedFile = await processDocumentImage(file);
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

            await addFiles([file]);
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
                        alert('new quicktools camera')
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
    );
}

export default DocumentScanner;