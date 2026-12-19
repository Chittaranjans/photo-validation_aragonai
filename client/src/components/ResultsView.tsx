import { CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import type { ImageUploadController } from '../hooks/useImageUpload';
import { ImageCard } from './ImageCard';
import { ImageSection } from './ImageSection';
import { SummaryCard } from './SummaryCard';

interface ResultsViewProps {
  upload: ImageUploadController;
  onOpenImage: (imageId: string) => void;
}

export function ResultsView({ upload, onOpenImage }: ResultsViewProps) {
  const { result, isComplete, deletingIds, deleteImage } = upload;
  if (!result) return null;

  const { counts, groups } = result;
  const inProgress = counts.pending + counts.processing;

  const handleDelete = (imageId: string) => {
    void deleteImage(imageId);
  };

  return (
    <div className="space-y-6">
      <SummaryCard result={result} isComplete={isComplete} onReset={upload.reset} />

      <div className="space-y-7">
        <ImageSection
          title="Processing"
          description="Checks run one at a time and results update live."
          count={groups.processing.length}
          tone="amber"
          icon={inProgress > 0 ? Loader2 : Clock}
          spinning={inProgress > 0}
          emptyMessage={
            counts.total === 0
              ? 'No photos in this upload.'
              : 'All caught up — nothing is being processed.'
          }
        >
          {groups.processing.map((image) => (
            <ImageCard
              key={image.id}
              image={image}
              onOpen={onOpenImage}
              onDelete={handleDelete}
              deleting={deletingIds.has(image.id)}
            />
          ))}
        </ImageSection>

        <ImageSection
          title="Accepted"
          description="Passed every check and ready for avatar training."
          count={groups.accepted.length}
          tone="emerald"
          icon={CheckCircle2}
          emptyMessage={
            isComplete
              ? 'No photos passed validation this time.'
              : 'Accepted photos will appear here as they finish.'
          }
        >
          {groups.accepted.map((image) => (
            <ImageCard
              key={image.id}
              image={image}
              onOpen={onOpenImage}
              onDelete={handleDelete}
              deleting={deletingIds.has(image.id)}
            />
          ))}
        </ImageSection>

        <ImageSection
          title="Rejected"
          description="Each card shows the exact check it failed."
          count={groups.rejected.length}
          tone="rose"
          icon={XCircle}
          emptyMessage={
            isComplete
              ? 'None of your photos were rejected.'
              : 'Rejected photos and reasons will appear here.'
          }
        >
          {groups.rejected.map((image) => (
            <ImageCard
              key={image.id}
              image={image}
              onOpen={onOpenImage}
              onDelete={handleDelete}
              deleting={deletingIds.has(image.id)}
            />
          ))}
        </ImageSection>
      </div>
    </div>
  );
}
