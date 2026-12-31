import { useState } from 'react';
import './ImageCompressor.css';
import JSZip from 'jszip';
import { Helmet } from 'react-helmet-async';

function compressImage(file, quality) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        const imageUrl = URL.createObjectURL(file);

        image.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;

            const ctx = canvas.getContext('2d');
            ctx.drawImage(image, 0, 0);

            canvas.toBlob(
                (blob) => {
                    URL.revokeObjectURL(imageUrl);

                    if (!blob) {
                        reject(new Error('Image compression failed'));
                        return;
                    }

                    resolve(blob);
                },
                'image/jpeg',
                quality
            );
        };

        image.src = imageUrl;
    });
}

function ImageCompressor() {
    const [images, setImages] = useState([]);
    const [quality, setQuality] = useState(0.7);
    const [compressedImages, setCompressedImages] = useState([]);
    const [isCompressing, setIsCompressing] = useState(false);


    const handleCompress = async () => {
        if (images.length === 0) return;

        setIsCompressing(true);
        setCompressedImages([]);

        try {
            const results = await Promise.all(
                images.map(async (image) => {
                    const blob = quality === 1
                        ? image.file
                        : await compressImage(image.file, quality);

                    return {
                        id: image.id,
                        name: quality === 1
                            ? image.file.name
                            : image.file.name.replace(/\.[^/.]+$/, '') + '.jpg',
                        originalSize: image.file.size,
                        compressedSize: blob.size,
                        blob,
                        preview: URL.createObjectURL(blob)
                    };
                })
            );

            setCompressedImages(results);
        } catch (error) {
            console.error('Compression failed:', error);
            alert('Image compression failed. Please try again.');
        } finally {
            setIsCompressing(false);
        }
    };
    const handleDownloadAll = async () => {
        try {
            const isSingle = compressedImages.length === 1;

            const fileName = isSingle
                ? compressedImages[0].name
                : 'QuickTools-Compressed-Images.zip';

            if (window.showSaveFilePicker) {
                // Save dialog sabse pehle open hoga
                const fileHandle = await window.showSaveFilePicker({
                    suggestedName: fileName
                });

                let downloadBlob;

                if (isSingle) {
                    downloadBlob = compressedImages[0].blob;
                } else {
                    const zip = new JSZip();

                    compressedImages.forEach(image => {
                        zip.file(image.name, image.blob);
                    });

                    downloadBlob = await zip.generateAsync({
                        type: 'blob'
                    });
                }

                const writable = await fileHandle.createWritable();
                await writable.write(downloadBlob);
                await writable.close();

                images.forEach(image =>
                    URL.revokeObjectURL(image.preview)
                );

                compressedImages.forEach(image =>
                    URL.revokeObjectURL(image.preview)
                );

                setImages([]);
                setCompressedImages([]);
                setQuality(0.7);

            } else {
                alert('Your browser does not support the Save dialog. Please use Chrome on desktop.');

            }

        } catch (error) {
            if (error.name !== 'AbortError') {
                console.error('Download error details:', error);
                alert('Download failed: ' + error.message);
            }
        }
    };

    return (
    <>
        <Helmet>
            <title>Image Compressor - Compress Images Online Free | QuickTools</title>
            <meta
                name="description"
                content="Compress JPG, PNG and WebP images online for free with QuickTools. Reduce image file size while maintaining good quality and download your compressed images easily."
            />
        </Helmet>

        <div className="image-compressor-page">
            <div className="image-compressor-container">
                <h1>Image Compressor</h1>
                <p>
                    Compress your images to reduce file size
                    while maintaining good quality.
                </p>

                <div className="image-upload-box">
                    <div className="upload-icon">🖼️</div>
                    <h2>Upload Your Images</h2>
                    <p>Select JPG, PNG or WebP images</p>

                    <label htmlFor="image-upload" className="custom-upload-btn">
                        Choose Images
                    </label>

                    <input
                        id="image-upload"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        onChange={(e) => {
                            const files = Array.from(e.target.files);

                            const newImages = files
                                .filter(file => file.type.startsWith('image/'))
                                .map(file => ({
                                    file,
                                    preview: URL.createObjectURL(file),
                                    id: crypto.randomUUID()
                                }));

                            images.forEach(image => URL.revokeObjectURL(image.preview));
                            compressedImages.forEach(image => URL.revokeObjectURL(image.preview));

                            setImages(newImages);
                            setCompressedImages([]);
                            e.target.value = '';
                        }}
                    />
                </div>

                {compressedImages.length === 0 && (
                    <div className="selected-images-section">
                        <h2>Selected {images.length === 1 ? 'Image' : 'Images'} ({images.length})</h2>

                        <div className="image-preview-grid">
                            {images.map((image) => (
                                <div className="image-preview-card" key={image.id}>
                                    <p className="preview-lable">Original Preview</p>
                                    <img
                                        src={image.preview}
                                        alt={image.file.name}
                                    />

                                    <div className="image-preview-info">
                                        <p>{image.file.name}</p>
                                        <span>
                                            {(image.file.size / 1024).toFixed(2)} KB
                                        </span>
                                    </div>

                                    <button
                                        type="button"
                                        className="remove-image-btn"
                                        onClick={() => {
                                            URL.revokeObjectURL(image.preview);
                                            setImages(prev =>
                                                prev.filter(item => item.id !== image.id)
                                            );
                                        }}
                                    >
                                        ×
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                {images.length > 0 && compressedImages.length === 0 && (
                    <div className="quality-section">
                        <h2>Compression Quality</h2>

                        <input
                            type="range"
                            min="10"
                            max="100"
                            value={quality * 100}
                            onChange={(e) => setQuality(Number(e.target.value) / 100)}
                        />

                        <p>Quality: {Math.round(quality * 100)}%</p>
                        <button
                            type="button"
                            onClick={handleCompress}
                            disabled={images.length === 0 || isCompressing}
                        >
                            {isCompressing ? 'Compressing...' : 'Compress Images'}
                        </button>
                    </div>
                )}
                {compressedImages.length > 0 && (
                    <div className="compressed-results">
                        <h2>Compressed Images</h2>

                        <div className="comparison-grid">
                            {compressedImages.map((image) => {
                                const originalImage = images.find(
                                    item => item.id === image.id
                                );

                                return (
                                    <div className="comparison-card" key={image.id}>

                                        <div>
                                            <p className="preview-label">Original Preview</p>
                                            <img src={originalImage.preview} alt="Original" />
                                            <span>
                                                {(image.originalSize / 1024).toFixed(2)} KB
                                            </span>
                                        </div>

                                        <div>
                                            <p className="preview-label">Compressed Preview</p>
                                            <img src={image.preview} alt="Compressed" />
                                            <span>
                                                {(image.compressedSize / 1024).toFixed(2)} KB
                                            </span>
                                        </div>

                                    </div>
                                );
                            })}
                        </div>
                        <button
                            type="button"
                            className="download-all-btn"
                            onClick={handleDownloadAll}
                        >
                            {images.length === 1 ? 'Download Image' : 'Download All Images'}
                        </button>
                    </div>
                )}
            </div>
        </div>
    </>
    );
}

export default ImageCompressor;