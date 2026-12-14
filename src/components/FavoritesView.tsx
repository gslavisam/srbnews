import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {ChevronRight, GripVertical, RotateCcw, Star} from 'lucide-react';
import {SOURCES_CATALOG} from '../shared/sources';
import type {NewsSource} from '../shared/types';

interface SortableSourceRowProps {
  source: NewsSource;
  onSelectSource: (sourceId: string) => void;
  onRemoveFavorite: (sourceId: string) => void;
}

function SortableSourceRow({
  source,
  onSelectSource,
  onRemoveFavorite,
}: SortableSourceRowProps) {
  const {attributes, listeners, setNodeRef, transform, transition, isDragging} = useSortable({
    id: source.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center justify-between gap-2 rounded-2xl bg-[#161616] border px-3 py-2.5 transition-colors ${
        isDragging
          ? 'border-[#FF7A00] bg-[#1E1E1E] shadow-2xl z-10'
          : 'border-white/[0.08] hover:border-white/20'
      }`}
    >
      <button
        type="button"
        onClick={() => onRemoveFavorite(source.id)}
        aria-label={`Ukloni ${source.name} iz odabranih`}
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#FF7A00] hover:bg-white/5 transition-colors shrink-0"
      >
        <Star className="w-5 h-5 fill-[#FF7A00]" />
      </button>

      <button
        type="button"
        onClick={() => onSelectSource(source.id)}
        className="flex-1 min-w-0 text-left py-1.5 flex items-center justify-between gap-3 group"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-display text-[19px] font-semibold text-white group-hover:text-[#FF7A00] transition-colors truncate">
              {source.name}
            </span>
          </div>
          <p className="text-sm text-neutral-400 truncate mt-0.5">
            {source.shortName} · {source.group}
          </p>
        </div>
        <ChevronRight className="w-4 h-4 text-neutral-500 group-hover:text-[#FF7A00] shrink-0" />
      </button>

      <button
        type="button"
        aria-label={`Prevuci da promeniš redosled za ${source.name}`}
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-neutral-500 hover:text-neutral-200 touch-none cursor-grab active:cursor-grabbing shrink-0"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="w-5 h-5" />
      </button>
    </div>
  );
}

interface FavoritesViewProps {
  sources?: NewsSource[];
  favoriteIds: string[];
  onReorder: (nextIds: string[]) => void;
  onToggleFavorite: (sourceId: string) => void;
  onSelectSource: (sourceId: string) => void;
  onResetDefaults: () => void;
  onGoToCatalog: () => void;
}

export function FavoritesView({
  sources = SOURCES_CATALOG,
  favoriteIds,
  onReorder,
  onToggleFavorite,
  onSelectSource,
  onResetDefaults,
  onGoToCatalog,
}: FavoritesViewProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, {activationConstraint: {distance: 6}}),
    useSensor(TouchSensor, {activationConstraint: {delay: 140, tolerance: 6}}),
    useSensor(KeyboardSensor, {coordinateGetter: sortableKeyboardCoordinates}),
  );

  const sourceMap = new Map(sources.map((s) => [s.id, s]));
  const favoriteSources = favoriteIds
    .map((id) => sourceMap.get(id))
    .filter((s): s is NewsSource => Boolean(s));

  const handleDragEnd = (event: DragEndEvent) => {
    const {active, over} = event;
    if (!over || active.id === over.id) return;
    const oldIndex = favoriteIds.indexOf(String(active.id));
    const newIndex = favoriteIds.indexOf(String(over.id));
    if (oldIndex !== -1 && newIndex !== -1) {
      onReorder(arrayMove(favoriteIds, oldIndex, newIndex));
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Odabrane novine
          </h1>
          <p className="mt-1 text-base text-neutral-400">
            Prevuci ručicu sa desne strane za promenu redosleda ili dodirni portal da vidiš vesti.
          </p>
        </div>

        <button
          type="button"
          onClick={onResetDefaults}
          className="inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-lg bg-[#161616] border border-white/10 text-xs font-medium text-neutral-300 hover:text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Vrati podrazumevane
        </button>
      </div>

      {favoriteSources.length === 0 ? (
        <div className="rounded-2xl bg-[#161616] border border-white/[0.08] p-8 text-center">
          <Star className="w-8 h-8 text-[#FF7A00]/60 mx-auto" />
          <h2 className="mt-3 font-display text-lg font-semibold text-white">
            Nemaš odabranih portala
          </h2>
          <p className="mt-1.5 text-sm text-neutral-400 max-w-md mx-auto">
            Dodaj omiljene izvore u katalogu da bi pratio samo vesti koje te zanimaju.
          </p>
          <button
            type="button"
            onClick={onGoToCatalog}
            className="mt-5 inline-flex items-center justify-center h-11 px-5 rounded-xl bg-[#FF7A00] text-black text-sm font-semibold hover:bg-[#ff8c1a] transition-colors"
          >
            Otvori katalog portala
          </button>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={favoriteIds} strategy={verticalListSortingStrategy}>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {favoriteSources.map((source) => (
                <SortableSourceRow
                  key={source.id}
                  source={source}
                  onSelectSource={onSelectSource}
                  onRemoveFavorite={onToggleFavorite}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </section>
  );
}
