import { useState } from 'react';
import './PdfCompressor.css';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument } from 'pdf-lib';
import { Helmet } from 'react-helmet-async';
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

function PdfCompressor() {
    const [pdfFile, setPdfFile] = useState(null);
    const [isCompressing, setIsCompressing] = useState(false);
    const [targetSize, setTargetSize] = useState('');
    const [targetUnit, setTargetUnit] = useState('MB');
    const handlePdfUpload = (event) => {
        const selectedFile = event.target.files[0];

        if (selectedFile) {
            setPdfFile(selectedFile);
        }

        event.target.value = '';
    };
    const [compressionProgress, setCompressionProgress] = useState('');
    const createCompressedPdf = async (pdf, quality, scale) => {
        const compressedPdf = await PDFDocument.create();

        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const viewport = page.getViewport({ scale });
            const pageSize = page.getViewport({ scale: 1 });

            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);

            const context = canvas.getContext('2d');

            if (!context) {
                throw new Error('Unable to create canvas context.');
            }

            await page.render({
                canvasContext: context,
                viewport,
            }).promise;

            const imageBlob = await new Promise((resolve) => {
                canvas.toBlob(resolve, 'image/jpeg', quality);
            });

            if (!imageBlob) {
                throw new Error('Unable to compress PDF page.');
            }

            const imageBytes = new Uint8Array(
                await imageBlob.arrayBuffer()
            );

            const jpgImage = await compressedPdf.embedJpg(imageBytes);

            const pdfPage = compressedPdf.addPage([
                pageSize.width,
                pageSize.height,
            ]);
            pdfPage.drawImage(jpgImage, {
                x: 0,
                y: 0,
                width: pageSize.width,
                height: pageSize.height,
            });

            canvas.width = 0;
            canvas.height = 0;
        }

        return await compressedPdf.save();
    };
    const compressToTarget = async (file, targetBytes) => {
        setCompressionProgress('Reading PDF...');

        const fileBytes = new Uint8Array(
            await file.arrayBuffer()
        );

        const loadingTask = pdfjsLib.getDocument({
            data: fileBytes,
        });

        const pdf = await loadingTask.promise;

        try {
            const settings = [
                { quality: 0.85, scale: 1.5 },
                { quality: 0.75, scale: 1.2 },
                { quality: 0.65, scale: 1 },
                { quality: 0.55, scale: 0.8 },
                { quality: 0.40, scale: 0.6 },
                { quality: 0.30, scale: 0.45 },
            ];

            let bestResult = null;

            for (let i = 0; i < settings.length; i++) {
                setCompressionProgress(
                    `Trying compression level ${i + 1} of ${settings.length}...`
                );

                const result = await createCompressedPdf(
                    pdf,
                    settings[i].quality,
                    settings[i].scale
                );

                if (!bestResult || result.length < bestResult.length) {
                    bestResult = result;
                }

                if (result.length <= targetBytes) {
                    break;
                }
            }

            return bestResult;

        } finally {
            await loadingTask.destroy();
        }
    };
    const handleCompressPdf = async () => {
        if (!pdfFile) {
            alert('Please select a PDF file!');
            return;
        }

        const size = Number(targetSize);

        if (
            !targetSize ||
            !Number.isFinite(size) ||
            size <= 0 ||
            (targetUnit === 'KB' && (size < 200 || size > 1023)) ||
            (targetUnit === 'MB' && size < 1)
        ) {
            alert('Please enter a valid target PDF size!');
            return;
        }

        setIsCompressing(true);

        try {
            const targetBytes = size * (
                targetUnit === 'MB' ? 1024 * 1024 : 1024
            );

            const compressedBytes = await compressToTarget(
                pdfFile,
                targetBytes
            );

            const blob = new Blob([compressedBytes], {
                type: 'application/pdf',
            });

            const fileHandle = await window.showSaveFilePicker({
                suggestedName: 'QuickTools-Compressed.pdf',
                types: [
                    {
                        description: 'PDF File',
                        accept: {
                            'application/pdf': ['.pdf'],
                        },
                    },
                ],
            });

            const writable = await fileHandle.createWritable();
            await writable.write(blob);
            await writable.close();

            setPdfFile(null);
            setTargetSize('');

            if (blob.size <= targetBytes) {
                alert('PDF compressed successfully! Target size achieved.');
            } else {
                const actualSize = (blob.size / 1024).toFixed(2);

                alert(
                    `Your PDF has been compressed as much as possible! ` +
                    `Target size could not be reached. ` +
                    `Final PDF size: ${actualSize} KB. ` +
                    `Try a higher target size for better quality.`
                );
            }

        } catch (error) {
            if (error.name === 'AbortError') {
                return;
            }

            console.error('Compression Error:', error);
            alert(`Compression Error: ${error.message}`);
        } finally {
            setIsCompressing(false);
            setCompressionProgress('');
        }
    };

    return (
    <>
        <Helmet>
            <title>PDF Compressor - Reduce PDF File Size Online | QuickTools</title>
            <meta
                name="description"
                content="Compress PDF files online for free with QuickTools. Reduce PDF file size to your desired size and download your compressed PDF easily."
            />
        </Helmet>

        
        <div className="pdf-compressor-page">
            <h1>PDF Compressor</h1>
            <p>Compress your PDF files easily and quickly.</p>
            <div className="compress-upload-box">
                <div className="upload-icon">📄</div>

                <h2>Select PDF File</h2>
                <p>Choose a PDF file to compress</p>

                <input
                    type="file"
                    accept="application/pdf"
                    id="compress-pdf-upload"
                    hidden
                    onChange={handlePdfUpload}
                />

                <label
                    htmlFor="compress-pdf-upload"
                    className="upload-button"
                >
                    Choose PDF
                </label>

                <p className="selected-count">
                    {pdfFile ? pdfFile.name : 'No PDF selected'}
                </p>
                {pdfFile && (
                    <div className="target-size-box">
                        <label htmlFor="target-size">
                            Desired PDF Size:
                        </label>

                        <div className="target-size-input">
                            <input
                                type="number"
                                id="target-size"
                                placeholder={targetUnit === 'MB' ? '1' : '200'}
                                min={targetUnit === 'MB' ? '1' : '200'}
                                max={targetUnit === 'KB' ? '1023' : undefined}
                                step="1"
                                value={targetSize}
                                onChange={(e) => setTargetSize(e.target.value)}
                            />

                            <select
                                value={targetUnit}
                                onChange={(e) => {
                                    setTargetUnit(e.target.value);
                                    setTargetSize('');
                                }}
                            >
                                <option value="KB">KB</option>
                                <option value="MB">MB</option>
                            </select>
                        </div>
                    </div>
                )}
                {pdfFile && (
                    <button
                        type="button"
                        className="compress-pdf-button"
                        onClick={handleCompressPdf}
                        disabled={isCompressing}
                    >
                        {isCompressing ? 'Compressing...' : 'Compress PDF'}
                    </button>
                )}
                {isCompressing && (
                    <p className="compression-progress">
                        {compressionProgress || 'Starting compression...'}
                    </p>
                )}
            </div>
        </div>
    </>
    );
}

export default PdfCompressor;