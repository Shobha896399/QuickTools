import { PDFDocument } from 'pdf-lib';
import './ImageToPdf.css';
import { useState } from 'react';
import { Helmet } from 'react-helmet-async';

function ImageToPdf() {
  const [images, setImages] = useState([]);
  const [isConverting, setIsConverting] = useState(false);
  const handleImageUpload = (event) => {
    const selectedFiles = Array.from(event.target.files);
    setImages(selectedFiles);
    event.target.value = '';
  };
  const moveImage = (index, direction) => {
    const newImages = [...images];
    const newIndex = index + direction;

    if (newIndex < 0 || newIndex >= images.length) {
      return;
    }

    [newImages[index], newImages[newIndex]] = [
      newImages[newIndex],
      newImages[index],
    ];

    setImages(newImages);
  };
  const convertToPdf = async () => {
    if (images.length === 0) {
      alert('Please upload at least one image!');
      return;
    }

    setIsConverting(true);

    try {
      const pdfDoc = await PDFDocument.create();

      for (const image of images) {
        const imageBytes = await image.arrayBuffer();

        let pdfImage;

        if (
          image.type === 'image/jpeg' ||
          image.type === 'image/jpg'
        ) {
          pdfImage = await pdfDoc.embedJpg(imageBytes);
        } else if (image.type === 'image/png') {
          pdfImage = await pdfDoc.embedPng(imageBytes);
        } else {
          throw new Error('Please select only JPG or PNG images.');
        }

        const isLandscape = pdfImage.width > pdfImage.height;

        const pageWidth = isLandscape ? 841.89 : 595.28;
        const pageHeight = isLandscape ? 595.28 : 841.89;

        const page = pdfDoc.addPage([pageWidth, pageHeight]);

        const margin = 30;

        const scale = Math.min(
          (pageWidth - margin * 2) / pdfImage.width,
          (pageHeight - margin * 2) / pdfImage.height
        );

        const imageWidth = pdfImage.width * scale;
        const imageHeight = pdfImage.height * scale;

        page.drawImage(pdfImage, {
          x: (pageWidth - imageWidth) / 2,
          y: (pageHeight - imageHeight) / 2,
          width: imageWidth,
          height: imageHeight,
        });
      }

      const pdfBytes = await pdfDoc.save();

      const blob = new Blob([pdfBytes], {
        type: 'application/pdf',
      });

      const link = document.createElement('a');
      const pdfUrl = URL.createObjectURL(blob);

      link.href = pdfUrl;
      link.download = 'QuickTools-Images.pdf';
      link.click();

      setTimeout(() => URL.revokeObjectURL(pdfUrl), 1000);

    } catch (error) {
      console.error('PDF Conversion Error:', error);
      alert(error.message || 'Something went wrong while creating PDF.');

    } finally {
      setIsConverting(false);
    }
  };

  return (

    <>
      <Helmet>
        <title>Image to PDF Converter - Free Online Tool | QuickTools</title>
        <meta
          name="description"
          content="Convert multiple JPG and PNG images into a single PDF file for free with QuickTools. Upload, arrange and download your PDF easily."
        />
      </Helmet>
      <div className="image-to-pdf-page">
        <h1>Image to PDF Converter</h1>

        <p>
          Convert your JPG and PNG images into a single PDF file.
        </p>

        <div className="upload-box">
          <div className="upload-icon">📁</div>

          <h2>Upload Your Images</h2>

          <p>Select images from your device</p>

          <input
            type="file"
            accept="image/jpeg,image/png"
            multiple
            onChange={handleImageUpload}
            id="image-upload"
            hidden
          />

          <label htmlFor="image-upload" className="upload-button">
            Choose Images
          </label>

          <p className="selected-count">
            {images.length > 0
              ? `${images.length} images selected`
              : 'No images selected'}
          </p>
        </div>
        {images.length > 0 && (
          <div className="image-preview">
            <h2>
              Selected {images.length === 1 ? 'Image' : 'Images'} ({images.length})
            </h2>

            <div className="preview-grid">
              {images.map((image, index) => (
                <div className="preview-item" key={index}>
                  <img
                    src={URL.createObjectURL(image)}
                    alt={`Preview ${index + 1}`}
                  />
                  <p>{image.name}</p>
                  <div className="reorder-buttons">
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
                    className="remove-image"
                    onClick={() =>
                      setImages(images.filter((_, i) => i !== index))
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        {images.length > 0 && (
          <button
            type="button"
            onClick={convertToPdf}
            className="convert-button"
            disabled={isConverting}
          >
            {isConverting ? 'Converting...' : 'Convert to PDF'}
          </button>
        )}
      </div>
    </>
  );
}

export default ImageToPdf;