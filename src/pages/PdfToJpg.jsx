import { useState, useRef } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import JSZip from 'jszip';
import './PdfToJpg.css';
import { Helmet } from 'react-helmet-async';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

function PdfToJpg() {
  const [pdfFile, setPdfFile] = useState(null);
  const [totalPages, setTotalPages] = useState(0);
  const [previewImage, setPreviewImage] = useState('');
  const [previewImages, setPreviewImages] = useState([]);
  const uploadId = useRef(0);

  const handlePdfUpload = (event) => {
    const selectedFile = event.target.files[0];

    if (selectedFile) {
      uploadId.current += 1;

      setTotalPages(0);
      setPreviewImages([]);
      setPreviewImage('');

      setPdfFile(selectedFile);
      loadPdf(selectedFile, uploadId.current);
    }

    event.target.value = '';
  };
  const loadPdf = async (file, currentUploadId) => {
    try {
      const arrayBuffer = await file.arrayBuffer();

      const typedArray = new Uint8Array(arrayBuffer);

      const pdf = await pdfjsLib.getDocument({
        data: typedArray,
      }).promise;

      if (currentUploadId !== uploadId.current) return;

      setTotalPages(pdf.numPages);

      const images = [];

      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);

        const viewport = page.getViewport({ scale: 1.5 });

        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');

        canvas.width = viewport.width;
        canvas.height = viewport.height;

        await page.render({
          canvasContext: context,
          viewport,
        }).promise;

        if (currentUploadId !== uploadId.current) return;

        const imageUrl = canvas.toDataURL('image/jpeg');

        images.push({
          pageNumber,
          imageUrl,
        });
      }

      if (currentUploadId !== uploadId.current) return;

      setPreviewImages(images);
      setPreviewImage('');

    } catch (error) {
      if (currentUploadId !== uploadId.current) return;

      console.error('PDF Loading Error:', error);

      setPdfFile(null);
      setTotalPages(0);
      setPreviewImages([]);

      alert('Unable to convert this PDF. Please try another PDF file.');
    }
  };
  const handleDownloadAll = async () => {
    if (previewImages.length === 0) {
      return;
    }

    try {
      if (!window.showSaveFilePicker) {
        alert('Your browser does not support this save option.');
        return;
      }

      const zip = new JSZip();

      previewImages.forEach((image) => {
        const base64Data = image.imageUrl.split(',')[1];

        zip.file(
          `QuickTools-Page-${image.pageNumber}.jpg`,
          base64Data,
          { base64: true }
        );
      });

      const zipBlob = await zip.generateAsync({
        type: 'blob',
      });

      const fileHandle = await window.showSaveFilePicker({
        suggestedName: 'QuickTools-JPG-Images.zip',
        types: [
          {
            description: 'ZIP Archive',
            accept: {
              'application/zip': ['.zip'],
            },
          },
        ],
      });

      const writable = await fileHandle.createWritable();

      await writable.write(zipBlob);
      await writable.close();

      setPdfFile(null);
      setTotalPages(0);
      setPreviewImages([]);
      setPreviewImage('');

    } catch (error) {
      if (error.name === 'AbortError') {
        return;
      }

      console.error('Download Error:', error);
      alert('Unable to download images.');
    }
  };

  return (
  <>
    <Helmet>
      <title>PDF to JPG Converter - Free Online Tool | QuickTools</title>
      <meta
        name="description"
        content="Convert PDF pages into JPG images online for free with QuickTools. Preview and download individual JPG images or all pages in a ZIP file."
      />
    </Helmet>

    <div className="pdf-to-jpg-page">
      <h1>PDF to JPG Converter</h1>

      <p>
        Convert your PDF pages into high-quality JPG images.
      </p>

      <div className="pdf-upload-box">
        <div className="upload-icon">📄</div>

        <h2>Upload Your PDF</h2>

        <p>Select a PDF file from your device</p>

        <input
          type="file"
          accept="application/pdf"
          id="pdf-upload"
          hidden
          onChange={handlePdfUpload}
        />

        <label htmlFor="pdf-upload" className="upload-button">
          Choose PDF
        </label>

        <p className="selected-count">
          {pdfFile ? pdfFile.name : 'No PDF selected'}
        </p>
        {totalPages > 0 && (
          <p className="page-count">
            Total Pages: {totalPages}
          </p>
        )}
      </div>
      {previewImages.length > 0 && (
        <div className="pdf-preview">
          <h2>Converted Pages ({previewImages.length})</h2>
          <button
            type="button"
            className="download-all-button"
            onClick={handleDownloadAll}
          >
            Download All JPGs (ZIP)
          </button>

          <div className="pdf-preview-grid">
            {previewImages.map((image) => (
              <div className="pdf-preview-item" key={image.pageNumber}>
                <h3>Page {image.pageNumber}</h3>

                <img
                  src={image.imageUrl}
                  alt={`PDF Page ${image.pageNumber}`}
                />
                <a
                  href={image.imageUrl}
                  download={`QuickTools-Page-${image.pageNumber}.jpg`}
                  className="download-jpg-button"
                >
                  Download JPG
                </a>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  </>
  );
}

export default PdfToJpg;