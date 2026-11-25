import { useState } from 'react';
import './DocumentScanner.css';
import { PDFDocument } from 'pdf-lib';

function DocumentScanner() {
    const [images, setImages] = useState([]);
    const [imagePreviews, setImagePreviews] = useState([]);

    const handleImageUpload = async (event) => {
        const selectedFiles = Array.from(event.target.files);

        try {
            const optimizedFiles = [];

            for (const file of selectedFiles) {
                const bitmap = await createImageBitmap(file, {
                    resizeWidth: 1600,
                    resizeQuality: 'high',
                });

                const maxSize = 1600;
                const scale = Math.min(
                    1,
                    maxSize / Math.max(bitmap.width, bitmap.height)
                );

                const canvas = document.createElement('canvas');

                canvas.width = Math.round(bitmap.width * scale);
                canvas.height = Math.round(bitmap.height * scale);

                const context = canvas.getContext('2d');

                if (!context) {
                    bitmap.close();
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

                const blob = await new Promise((resolve, reject) => {
                    canvas.toBlob(
                        (result) => {
                            if (result) resolve(result);
                            else reject(new Error('Image optimization failed.'));
                        },
                        'image/jpeg',
                        0.75
                    );
                });

                bitmap.close();

                const optimizedFile = new File(
                    [blob],
                    file.name.replace(/\.[^/.]+$/, '') + '.jpg',
                    { type: 'image/jpeg' }
                );

                optimizedFiles.push(optimizedFile);

                canvas.width = 0;
                canvas.height = 0;
            }

            setImages((prev) => [...prev, ...optimizedFiles]);

            setImagePreviews((prev) => [
                ...prev,
                ...optimizedFiles.map((file) => URL.createObjectURL(file)),
            ]);

        } catch (error) {
            console.error(error);
            alert('Image could not be processed. Please try another image.');
        } finally {
            event.target.value = '';
        }
    };
    const moveImage = (index, direction) => {
        const newImages = [...images];
        const newPreviews = [...imagePreviews];

        const newIndex = index + direction;

        if (newIndex < 0 || newIndex >= images.length) {
            return;
        }

        [newImages[index], newImages[newIndex]] =
            [newImages[newIndex], newImages[index]];

        [newPreviews[index], newPreviews[newIndex]] =
            [newPreviews[newIndex], newPreviews[index]];

        setImages(newImages);
        setImagePreviews(newPreviews);
    };
    const convertToPdf = async () => {
        if (images.length === 0) {
            alert('Please select at least one image!');
            return;
        }

        try {
            const pdfDoc = await PDFDocument.create();

            for (const image of images) {
                const imageBytes = await image.arrayBuffer();

                let pdfImage;

                if (image.type === 'image/jpeg' || image.type === 'image/jpg') {
                    pdfImage = await pdfDoc.embedJpg(imageBytes);
                } else if (image.type === 'image/png') {
                    pdfImage = await pdfDoc.embedPng(imageBytes);
                } else {
                    alert('Only JPG and PNG images are supported currently.');
                    return;
                }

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

                const x = (pageWidth - imageWidth) / 2;
                const y = (pageHeight - imageHeight) / 2;

                const page = pdfDoc.addPage([pageWidth, pageHeight]);

                page.drawImage(pdfImage, {
                    x,
                    y,
                    width: imageWidth,
                    height: imageHeight,
                });
            }

            const pdfBytes = await pdfDoc.save();

            const blob = new Blob([pdfBytes], {
                type: 'application/pdf',
            });

            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');

            link.href = url;
            link.download = 'QuickTools-Scanned-Document.pdf';
            link.click();

            // Clear selected images and previews
            imagePreviews.forEach((preview) => {
                URL.revokeObjectURL(preview);
            });

            setImages([]);
            setImagePreviews([]);

            setTimeout(() => {
                URL.revokeObjectURL(url);
            }, 1000);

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
                <label
                    htmlFor="camera-upload"
                    className="scanner-button"
                >
                    📸 Open Camera
                </label>

                <label
                    htmlFor="gallery-upload"
                    className="scanner-button"
                >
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
                                    onClick={() => {
                                        URL.revokeObjectURL(imagePreviews[index]);

                                        setImages((prev) =>
                                            prev.filter((_, i) => i !== index)
                                        );

                                        setImagePreviews((prev) =>
                                            prev.filter((_, i) => i !== index)
                                        );
                                    }}
                                >
                                    ×
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

export default DocumentScanner;