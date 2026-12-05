import '../../shared/ui/feedback/status-lamp.css';
import './joint-selection.css';

export default function JointSampleDetectionStatus({ detected }) {
  return <span className="joint-sample-detection-status status-lamp" data-detected={detected}>
    {detected ? '该样本已检出' : '该样本未检出'}
  </span>;
}
