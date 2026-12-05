import { detectionBatchLabel } from './jointDetection';
import './joint-linked-sample.css';

export default function JointLinkedSample({ sample }) {
  return <span className="joint-linked-sample">
    <strong>联动样本</strong> {sample.sampleCode} · {sample.group} · {detectionBatchLabel(sample.batch)}
  </span>;
}
