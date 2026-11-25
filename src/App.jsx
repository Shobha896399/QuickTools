import { Routes, Route } from 'react-router-dom';
import Home from './pages/Home';
import ImageToPdf from './pages/ImageToPdf';
import PdfToJpg from './pages/PdfToJpg';
import MergePdf from './pages/MergePdf';
import PdfCompressor from './pages/PdfCompressor';
import DocumentScanner from './pages/DocumentScanner';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/image-to-pdf" element={<ImageToPdf />} />
      <Route path="/pdf-to-jpg" element={<PdfToJpg />} />
      <Route path="/merge-pdf" element={<MergePdf />} />
      <Route path="/pdf-compressor" element={<PdfCompressor />} />
      <Route path="/document-scanner" element={<DocumentScanner />} />
    </Routes>
  );
}

export default App;