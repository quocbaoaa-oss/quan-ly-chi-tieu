import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { CategoryGroup, CategoryItem, ColorKey } from '../types/finance';
import { COLOR_KEYS, COLOR_STYLES, formatCompactVND } from '../utils/format';

interface CategoriesViewProps {
  initialGroup: CategoryGroup;
  categories: Record<CategoryGroup, CategoryItem[]>;
  onBack: () => void;
  onAdd: (
    group: CategoryGroup,
    payload: { name: string; scope: 'Chung' | 'Riêng'; color: ColorKey; budget?: number }
  ) => void;
  onUpdate: (
    group: CategoryGroup,
    id: string,
    payload: { name: string; scope: 'Chung' | 'Riêng'; color: ColorKey; budget?: number }
  ) => void;
  onToggle: (group: CategoryGroup, id: string) => void;
  onDelete: (group: CategoryGroup, id: string) => void;
}

const LABELS: Record<CategoryGroup, string> = {
  income: 'Thu',
  expense: 'Chi',
  invest: 'Đầu tư',
};

export function CategoriesView({
  initialGroup,
  categories,
  onBack,
  onAdd,
  onUpdate,
  onToggle,
  onDelete,
}: CategoriesViewProps) {
  const [group, setGroup] = useState<CategoryGroup>(initialGroup);
  const [newName, setNewName] = useState('');
  const [newScope, setNewScope] = useState<'Chung' | 'Riêng'>('Chung');
  const [newColor, setNewColor] = useState<ColorKey>(
    initialGroup === 'income' ? 'emerald' : initialGroup === 'invest' ? 'sky' : 'rose'
  );
  const [newBudget, setNewBudget] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editScope, setEditScope] = useState<'Chung' | 'Riêng'>('Chung');
  const [editColor, setEditColor] = useState<ColorKey>('rose');
  const [editBudget, setEditBudget] = useState('');

  const isExpense = group === 'expense';
  const list = categories[group];

  const handleGroupChange = (next: CategoryGroup) => {
    setGroup(next);
    setEditingId(null);
    setNewColor(next === 'income' ? 'emerald' : next === 'invest' ? 'sky' : 'rose');
    setNewBudget('');
  };

  const handleAdd = () => {
    if (!newName.trim()) return;
    onAdd(group, {
      name: newName,
      scope: newScope,
      color: newColor,
      budget: isExpense ? parseInt(newBudget.replace(/\D/g, ''), 10) || 0 : undefined,
    });
    setNewName('');
    setNewBudget('');
  };

  const startEdit = (item: CategoryItem) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditScope(item.scope);
    setEditColor(item.color);
    setEditBudget(item.budget ? String(item.budget) : '');
  };

  const saveEdit = () => {
    if (!editingId || !editName.trim()) return;
    onUpdate(group, editingId, {
      name: editName,
      scope: editScope,
      color: editColor,
      budget: isExpense ? parseInt(editBudget.replace(/\D/g, ''), 10) || 0 : undefined,
    });
    setEditingId(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-0.5">
        <div>
          <h1 className="text-lg font-bold text-slate-800">Quản lý Danh mục</h1>
          <p className="text-xs text-slate-500">Sửa tên (đồng bộ lịch sử), màu &amp; hạn mức tháng</p>
        </div>
        <button type="button" onClick={onBack} className="text-xs font-semibold text-emerald-600">
          Quay lại
        </button>
      </div>

      {/* Group Tabs */}
      <div className="grid grid-cols-3 p-1 rounded-2xl bg-slate-200/70 text-xs">
        {(['income', 'expense', 'invest'] as CategoryGroup[]).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => handleGroupChange(g)}
            className={`py-1.5 rounded-xl transition-all ${
              group === g ? 'bg-white text-emerald-600 font-semibold shadow-sm' : 'text-slate-500'
            }`}
          >
            {LABELS[g]}
          </button>
        ))}
      </div>

      {/* Add Form */}
      <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-sm space-y-2.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Thêm danh mục {LABELS[group].toLowerCase()}
        </p>
        <div className="flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            placeholder="Tên danh mục mới..."
            className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:border-emerald-400"
          />
          <button
            type="button"
            onClick={() => setNewScope((s) => (s === 'Chung' ? 'Riêng' : 'Chung'))}
            className="px-2.5 py-2 text-xs rounded-xl bg-slate-100 text-slate-700 font-medium shrink-0"
          >
            {newScope}
          </button>
          <button
            type="button"
            onClick={handleAdd}
            className="px-3.5 py-2 text-xs rounded-xl bg-emerald-500 text-white font-semibold shrink-0"
          >
            Thêm
          </button>
        </div>

        {isExpense && (
          <input
            type="number"
            min="0"
            step="100000"
            value={newBudget}
            onChange={(e) => setNewBudget(e.target.value)}
            placeholder="Hạn mức tháng (VNĐ, không bắt buộc)..."
            className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 border border-slate-200 tabular-nums focus:outline-none focus:border-emerald-400"
          />
        )}

        <div className="flex items-center justify-between pt-0.5">
          <span className="text-xs text-slate-400">Màu đại diện</span>
          <div className="flex items-center gap-2">
            {COLOR_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setNewColor(k)}
                className={`w-6 h-6 rounded-full ${COLOR_STYLES[k].dot} ${
                  newColor === k ? 'ring-2 ring-offset-2 ring-slate-400 scale-105' : 'opacity-65'
                } transition-all`}
                aria-label={k}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Category List */}
      <div className="rounded-2xl bg-white border border-slate-100 shadow-sm divide-y divide-slate-100 px-3.5">
        {list.map((c) => {
          const cs = COLOR_STYLES[c.color] ?? COLOR_STYLES.rose;
          if (editingId === c.id) {
            return (
              <div key={c.id} className="py-3 space-y-2.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 border border-emerald-300 font-medium focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setEditScope((s) => (s === 'Chung' ? 'Riêng' : 'Chung'))}
                    className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-100 text-slate-700 font-medium shrink-0"
                  >
                    {editScope}
                  </button>
                </div>
                {isExpense && (
                  <input
                    type="number"
                    min="0"
                    step="100000"
                    value={editBudget}
                    onChange={(e) => setEditBudget(e.target.value)}
                    placeholder="Hạn mức tháng (VNĐ)..."
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 border border-slate-200 tabular-nums focus:outline-none focus:border-emerald-400"
                  />
                )}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {COLOR_KEYS.map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setEditColor(k)}
                        className={`w-6 h-6 rounded-full ${COLOR_STYLES[k].dot} ${
                          editColor === k ? 'ring-2 ring-offset-2 ring-slate-400' : 'opacity-60'
                        }`}
                        aria-label={k}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-2.5 py-1 text-xs rounded-lg bg-slate-100 text-slate-600 font-medium"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      onClick={saveEdit}
                      className="px-2.5 py-1 text-xs rounded-lg bg-emerald-500 text-white font-semibold"
                    >
                      Lưu
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div
              key={c.id}
              className={`py-3 flex items-center justify-between gap-2 ${c.active ? '' : 'opacity-50'}`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span className={`w-3 h-3 rounded-full ${cs.dot} mt-1 shrink-0`} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-800 truncate">{c.name}</div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 mt-0.5">
                    <span>
                      Phạm vi: <strong className="text-slate-600 font-medium">{c.scope}</strong>
                    </span>
                    {isExpense && (c.budget ?? 0) > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md ${cs.bgSoft} ${cs.text} font-medium tabular-nums`}
                      >
                        HM: {formatCompactVND(c.budget ?? 0)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => startEdit(c)}
                  className="p-1.5 text-slate-400 hover:text-emerald-600"
                  title="Sửa danh mục"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggle(group, c.id)}
                  className={`px-2 py-1 text-xs rounded-lg font-medium ${
                    c.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {c.active ? 'Bật' : 'Ẩn'}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(group, c.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-500"
                  title="Xóa danh mục"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
