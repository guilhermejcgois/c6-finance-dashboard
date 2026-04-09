import { useState, useEffect, useCallback } from 'react';
import type { CategoryDto, CategoryRuleDto } from '@c6/shared';
import {
  getCategories,
  createCategory,
  getCategoryRules,
  createCategoryRule,
  updateCategoryRule,
} from '../services/categories.service';

// ─── Constantes ───────────────────────────────────────────────────────────────

// Categorias automáticas padrão do C6 Bank (campo Categoria da fatura)
const AUTO_CATEGORIES = [
  'Restaurante / Lanchonete / Bar',
  'Supermercados / Mercearia / Padarias / Lojas de Conveniência',
  'Transporte/Pedágio',
  'Transporte/Estacionamento',
  'Pagamento de Fatura',
  'Transferência/Pix',
  'Receita/Pix',
  'Pagamento/Boleto',
  'Receita/TED',
  'Transferência/TED',
  'Encargos/Juros',
  'Encargos/IOF',
  'Serviços/Seguro',
  'Sem Categoria',
  'Automotivo',
  'Educação',
  'Entretenimento',
  'Farmácia / Drogaria',
  'Saúde',
  'Serviços',
  'Vestuário',
  'Viagem',
  'Outros',
];

const MATCH_TYPE_LABELS: Record<string, string> = {
  prefix: 'Prefixo',
  contains: 'Contém',
  exact: 'Exato',
};

const FEEDBACK_DURATION_MS = 5000;

// ─── Tipos locais ─────────────────────────────────────────────────────────────

type Tab = 'categories' | 'rules';

interface RuleFormState {
  pattern: string;
  matchType: 'prefix' | 'contains' | 'exact';
  categoryName: string;
  priority: string;
}

const EMPTY_RULE_FORM: RuleFormState = {
  pattern: '',
  matchType: 'prefix',
  categoryName: '',
  priority: '50',
};

// ─── Subcomponentes ───────────────────────────────────────────────────────────

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-12 text-gray-400 text-sm">
      Carregando…
    </div>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
      {message}
    </div>
  );
}

function SuccessMessage({ message }: { message: string }) {
  return (
    <div className="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-700 flex items-center gap-2">
      <span>✓</span>
      <span>{message}</span>
    </div>
  );
}

// ─── Painel: Categorias Personalizadas ───────────────────────────────────────

interface CategoriesPanelProps {
  categories: CategoryDto[];
  loading: boolean;
  error: string | null;
  onCreated: (category: CategoryDto) => void;
}

function CategoriesPanel({ categories, loading, error, onCreated }: CategoriesPanelProps) {
  const [name, setName] = useState('');
  const [selectedParents, setSelectedParents] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const toggleParent = (cat: string) => {
    setSelectedParents((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Informe um nome para a categoria.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const created = await createCategory({
        name: trimmedName,
        parentCategoryIds: selectedParents,
      });
      onCreated(created);
      setName('');
      setSelectedParents([]);
      setSuccess(`Categoria "${created.name}" criada com sucesso.`);
      setTimeout(() => setSuccess(null), FEEDBACK_DURATION_MS);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? String((err as { message: unknown }).message)
        : 'Erro ao criar categoria.';
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ── Formulário de criação ── */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <h3 className="text-base font-semibold text-gray-800 mb-4">Nova Categoria Personalizada</h3>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Nome */}
          <div className="flex flex-col gap-1">
            <label htmlFor="cat-name" className="text-xs font-medium text-gray-500 uppercase tracking-wide">
              Nome da categoria
            </label>
            <input
              id="cat-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Alimentação"
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={submitting}
            />
          </div>

          {/* Seleção de categorias automáticas */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">
              Categorias automáticas a agrupar
            </span>
            <p className="text-xs text-gray-400">
              Selecione as categorias automáticas que serão agrupadas nesta categoria personalizada.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto border border-gray-200 rounded-lg p-3">
              {AUTO_CATEGORIES.map((cat) => (
                <label key={cat} className="flex items-center gap-2 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={selectedParents.includes(cat)}
                    onChange={() => toggleParent(cat)}
                    disabled={submitting}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-sm text-gray-700 group-hover:text-gray-900 truncate" title={cat}>
                    {cat}
                  </span>
                </label>
              ))}
            </div>
            {selectedParents.length > 0 && (
              <p className="text-xs text-blue-600">
                {selectedParents.length} categoria{selectedParents.length > 1 ? 's' : ''} selecionada{selectedParents.length > 1 ? 's' : ''}
              </p>
            )}
          </div>

          {formError && <ErrorMessage message={formError} />}
          {success && <SuccessMessage message={success} />}

          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {submitting ? 'Criando…' : 'Criar Categoria'}
          </button>
        </form>
      </div>

      {/* ── Listagem ── */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-base font-semibold text-gray-800">
            Categorias Personalizadas
            {categories.length > 0 && (
              <span className="ml-2 text-sm font-normal text-gray-400">({categories.length})</span>
            )}
          </h3>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : error ? (
          <div className="p-5"><ErrorMessage message={error} /></div>
        ) : categories.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-gray-400">
            <p className="text-sm">Nenhuma categoria personalizada criada ainda.</p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {categories.map((cat) => (
              <li key={cat.id} className="px-5 py-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-800">{cat.name}</p>
                    {cat.parentCategoryIds.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {cat.parentCategoryIds.map((parent) => (
                          <span
                            key={parent}
                            className="inline-block px-2 py-0.5 bg-blue-50 text-blue-700 text-xs rounded-full"
                          >
                            {parent}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-gray-400 mt-1">Sem categorias agrupadas</p>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ─── Painel: Regras de Categorização ─────────────────────────────────────────

interface RulesPanelProps {
  rules: CategoryRuleDto[];
  loading: boolean;
  error: string | null;
  onSaved: (rule: CategoryRuleDto, recategorizedCount: number) => void;
}

function RulesPanel({ rules, loading, error, onSaved }: RulesPanelProps) {
  const [form, setForm] = useState<RuleFormState>(EMPTY_RULE_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Task 13.4: feedback de recategorização
  const [feedback, setFeedback] = useState<string | null>(null);

  const setField = <K extends keyof RuleFormState>(key: K, value: RuleFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleEdit = (rule: CategoryRuleDto) => {
    setEditingId(rule.id);
    setForm({
      pattern: rule.pattern,
      matchType: rule.matchType,
      categoryName: rule.categoryName,
      priority: String(rule.priority),
    });
    setFormError(null);
    setFeedback(null);
  };

  const handleCancel = () => {
    setEditingId(null);
    setForm(EMPTY_RULE_FORM);
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedPattern = form.pattern.trim();
    const trimmedCategory = form.categoryName.trim();
    const priorityNum = parseInt(form.priority, 10);

    if (!trimmedPattern) {
      setFormError('Informe o padrão da regra.');
      return;
    }
    if (!trimmedCategory) {
      setFormError('Informe o nome da categoria.');
      return;
    }
    if (isNaN(priorityNum)) {
      setFormError('Prioridade deve ser um número inteiro.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setFeedback(null);

    const payload = {
      pattern: trimmedPattern,
      matchType: form.matchType,
      categoryName: trimmedCategory,
      priority: priorityNum,
    };

    try {
      const result = editingId
        ? await updateCategoryRule(editingId, payload)
        : await createCategoryRule(payload);

      // Task 13.4: exibir quantas transações foram recategorizadas
      const count = result.recategorized ?? 0;
      const msg = `Regra salva. ${count} transaç${count === 1 ? 'ão foi recategorizada' : 'ões foram recategorizadas'}.`;
      setFeedback(msg);
      setTimeout(() => setFeedback(null), FEEDBACK_DURATION_MS);

      onSaved(result.rule, count);
      setEditingId(null);
      setForm(EMPTY_RULE_FORM);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? String((err as { message: unknown }).message)
        : 'Erro ao salvar regra.';
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ── Formulário ── */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <h3 className="text-base font-semibold text-gray-800 mb-4">
          {editingId ? 'Editar Regra' : 'Nova Regra de Categorização'}
        </h3>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Padrão */}
            <div className="flex flex-col gap-1">
              <label htmlFor="rule-pattern" className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                Padrão
              </label>
              <input
                id="rule-pattern"
                type="text"
                value={form.pattern}
                onChange={(e) => setField('pattern', e.target.value)}
                placeholder="Ex: RECORRENCIA PIX"
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                disabled={submitting}
              />
            </div>

            {/* Tipo de correspondência */}
            <div className="flex flex-col gap-1">
              <label htmlFor="rule-match-type" className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                Tipo de correspondência
              </label>
              <select
                id="rule-match-type"
                value={form.matchType}
                onChange={(e) => setField('matchType', e.target.value as RuleFormState['matchType'])}
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                disabled={submitting}
              >
                <option value="prefix">Prefixo — título começa com o padrão</option>
                <option value="contains">Contém — título contém o padrão</option>
                <option value="exact">Exato — título é igual ao padrão</option>
              </select>
            </div>

            {/* Categoria */}
            <div className="flex flex-col gap-1">
              <label htmlFor="rule-category" className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                Categoria
              </label>
              <input
                id="rule-category"
                type="text"
                value={form.categoryName}
                onChange={(e) => setField('categoryName', e.target.value)}
                placeholder="Ex: Transferência/Recorrente"
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                disabled={submitting}
              />
            </div>

            {/* Prioridade */}
            <div className="flex flex-col gap-1">
              <label htmlFor="rule-priority" className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                Prioridade
              </label>
              <input
                id="rule-priority"
                type="number"
                value={form.priority}
                onChange={(e) => setField('priority', e.target.value)}
                placeholder="50"
                min={0}
                max={1000}
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                disabled={submitting}
              />
              <p className="text-xs text-gray-400">Maior valor = aplicada primeiro</p>
            </div>
          </div>

          {formError && <ErrorMessage message={formError} />}
          {feedback && <SuccessMessage message={feedback} />}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {submitting ? 'Salvando…' : editingId ? 'Salvar Alterações' : 'Criar Regra'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={handleCancel}
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-gray-600 rounded-lg border border-gray-300 hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                Cancelar
              </button>
            )}
          </div>
        </form>
      </div>

      {/* ── Listagem de regras ── */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-base font-semibold text-gray-800">
            Regras de Categorização
            {rules.length > 0 && (
              <span className="ml-2 text-sm font-normal text-gray-400">({rules.length})</span>
            )}
          </h3>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : error ? (
          <div className="p-5"><ErrorMessage message={error} /></div>
        ) : rules.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-gray-400">
            <p className="text-sm">Nenhuma regra de categorização cadastrada.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="text-left px-4 py-3 font-semibold text-gray-600">Padrão</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-600 whitespace-nowrap">Correspondência</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-600">Categoria</th>
                  <th className="text-center px-4 py-3 font-semibold text-gray-600 whitespace-nowrap">Prioridade</th>
                  <th className="text-center px-4 py-3 font-semibold text-gray-600">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rules.map((rule) => (
                  <tr
                    key={rule.id}
                    className={[
                      'hover:bg-gray-50 transition-colors',
                      editingId === rule.id ? 'bg-blue-50' : '',
                    ].join(' ')}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-gray-800">{rule.pattern}</td>
                    <td className="px-4 py-3">
                      <span className="inline-block px-2 py-0.5 bg-gray-100 text-gray-600 text-xs rounded-full">
                        {MATCH_TYPE_LABELS[rule.matchType] ?? rule.matchType}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-700">{rule.categoryName}</td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-block px-2 py-0.5 bg-blue-50 text-blue-700 text-xs font-medium rounded-full">
                        {rule.priority}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleEdit(rule)}
                        className="text-xs text-blue-600 hover:text-blue-800 font-medium underline"
                      >
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function CategoriesPage() {
  const [activeTab, setActiveTab] = useState<Tab>('categories');

  // ── Estado: categorias ─────────────────────────────────────────────────
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);

  // ── Estado: regras ─────────────────────────────────────────────────────
  const [rules, setRules] = useState<CategoryRuleDto[]>([]);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [rulesError, setRulesError] = useState<string | null>(null);

  // ── Carregamento inicial ───────────────────────────────────────────────
  const fetchCategories = useCallback(async () => {
    setCategoriesLoading(true);
    setCategoriesError(null);
    try {
      const data = await getCategories();
      setCategories(data);
    } catch {
      setCategoriesError('Erro ao carregar categorias. Verifique a conexão com a API.');
    } finally {
      setCategoriesLoading(false);
    }
  }, []);

  const fetchRules = useCallback(async () => {
    setRulesLoading(true);
    setRulesError(null);
    try {
      const data = await getCategoryRules();
      setRules(data);
    } catch {
      setRulesError('Erro ao carregar regras. Verifique a conexão com a API.');
    } finally {
      setRulesLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
    fetchRules();
  }, [fetchCategories, fetchRules]);

  // ── Handlers ───────────────────────────────────────────────────────────
  const handleCategoryCreated = useCallback((category: CategoryDto) => {
    setCategories((prev) => [...prev, category]);
  }, []);

  const handleRuleSaved = useCallback((savedRule: CategoryRuleDto) => {
    setRules((prev) => {
      const exists = prev.some((r) => r.id === savedRule.id);
      if (exists) {
        return prev.map((r) => (r.id === savedRule.id ? savedRule : r));
      }
      return [...prev, savedRule].sort((a, b) => b.priority - a.priority);
    });
  }, []);

  // ── Render ─────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-semibold text-gray-900">Categorias</h2>

      {/* ── Abas ── */}
      <div className="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('categories')}
          className={[
            'px-4 py-2 text-sm font-medium rounded-md transition-colors',
            activeTab === 'categories'
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-500 hover:text-gray-700',
          ].join(' ')}
        >
          🏷️ Categorias Personalizadas
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('rules')}
          className={[
            'px-4 py-2 text-sm font-medium rounded-md transition-colors',
            activeTab === 'rules'
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-500 hover:text-gray-700',
          ].join(' ')}
        >
          ⚙️ Regras de Categorização
        </button>
      </div>

      {/* ── Conteúdo da aba ── */}
      {activeTab === 'categories' ? (
        <CategoriesPanel
          categories={categories}
          loading={categoriesLoading}
          error={categoriesError}
          onCreated={handleCategoryCreated}
        />
      ) : (
        <RulesPanel
          rules={rules}
          loading={rulesLoading}
          error={rulesError}
          onSaved={handleRuleSaved}
        />
      )}
    </div>
  );
}
