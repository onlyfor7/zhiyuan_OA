import { useState } from "react";
import { AlignLeft, Banknote, Calendar, CalendarRange, CircleDot, Hash, Info, ListChecks, MousePointerClick, Paperclip, Type, User, type LucideIcon } from "lucide-react";

import type { CustomFormSchema, FormControlType, FormFieldDef } from "@lexflow/shared";
import { CONTROL_LABEL, newField, validateSchema } from "./form-model";
import { FormFieldControl, type FormPayload } from "./form-render";

/**
 * ② 表单设计步：左控件库（分组+图标）+ 中手机式预览画布（运行时真实渲染，所见即所得）+ 右字段属性抽屉。
 * 画布直接复用 FormFieldControl（editable 态）——设计器里长什么样，提交时就长什么样；key 仅属性抽屉可编辑。
 * 校验：key 唯一/合法、选项类 options 非空、min≤max（保存前客户端预检，服务端 400 落位由向导承接）。
 */

const CONTROL_ICON: Record<FormControlType, LucideIcon> = {
  text: Type,
  textarea: AlignLeft,
  note: Info,
  number: Hash,
  money: Banknote,
  radio: CircleDot,
  multi: ListChecks,
  date: Calendar,
  daterange: CalendarRange,
  person: User,
  file: Paperclip,
};

const PALETTE_GROUPS: Array<{ label: string; items: FormControlType[] }> = [
  { label: "文本", items: ["text", "textarea", "note"] },
  { label: "数值", items: ["number", "money"] },
  { label: "选项", items: ["radio", "multi"] },
  { label: "日期", items: ["date", "daterange"] },
  { label: "人员与其他", items: ["person", "file"] },
];

export function FormDesignStep({ schema, onChange }: { schema: CustomFormSchema; onChange: (s: CustomFormSchema) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const [demoPayload, setDemoPayload] = useState<FormPayload>({});
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const sel = schema.fields.find((f) => f.key === selected) ?? null;

  const patchField = (key: string, p: Partial<FormFieldDef>) => {
    onChange({ fields: schema.fields.map((f) => (f.key === key ? { ...f, ...p } : f)) });
    setFieldErr((e) => {
      const n = { ...e };
      for (const k of Object.keys(n)) if (k.startsWith(`fields.${schema.fields.findIndex((x) => x.key === key)}`)) delete n[k];
      return n;
    });
  };

  const add = (control: FormControlType) => {
    const f = newField(control, schema.fields);
    onChange({ fields: [...schema.fields, f] });
    setSelected(f.key);
  };

  const move = (key: string, dir: -1 | 1) => {
    const i = schema.fields.findIndex((f) => f.key === key);
    const j = i + dir;
    if (j < 0 || j >= schema.fields.length) return;
    const next = [...schema.fields];
    [next[i], next[j]] = [next[j], next[i]];
    onChange({ fields: next });
  };

  const remove = (key: string) => {
    onChange({ fields: schema.fields.filter((x) => x.key !== key) });
    if (selected === key) setSelected(null);
  };

  const dropOn = (targetKey: string) => {
    if (!dragKey || dragKey === targetKey) return;
    const fields = [...schema.fields];
    const from = fields.findIndex((f) => f.key === dragKey);
    const to = fields.findIndex((f) => f.key === targetKey);
    if (from < 0 || to < 0) return;
    const [moved] = fields.splice(from, 1);
    fields.splice(to, 0, moved);
    onChange({ fields });
  };

  const errOf = (suffix: string) => {
    const idx = sel ? schema.fields.findIndex((f) => f.key === sel.key) : -1;
    return idx >= 0 ? fieldErr[`fields.${idx}.${suffix}`] : undefined;
  };

  return (
    <div className="fw-formdesign">
      <div className="fw-palette">
        <span className="section-label">控件库</span>
        {PALETTE_GROUPS.map((g) => (
          <div className="fw-palette-group" key={g.label}>
            <small className="fw-palette-group-label">{g.label}</small>
            <div className="fw-palette-grid">
              {g.items.map((c) => {
                const Icon = CONTROL_ICON[c];
                return (
                  <button key={c} type="button" className="fw-palette-item" onClick={() => add(c)}>
                    <Icon size={15} aria-hidden />
                    <span>{CONTROL_LABEL[c]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="fw-canvas">
        <span className="section-label">表单预览（提交人视角）</span>
        <div className="fw-phone">
          {schema.fields.length === 0 ? (
            <div className="fw-empty fw-canvas-empty">
              <MousePointerClick size={22} aria-hidden />
              <p>点击或拖拽左侧控件至此处</p>
              <small>设计器里长什么样，提交时就长什么样</small>
            </div>
          ) : (
            schema.fields.map((f, i) => {
              const Icon = CONTROL_ICON[f.control];
              return (
                <div
                  key={f.key}
                  className={`fw-field-card ${selected === f.key ? "selected" : ""} ${dragKey === f.key ? "dragging" : ""} ${dropKey === f.key ? "drop-target" : ""}`}
                  onClick={() => setSelected(f.key)}
                  draggable
                  onDragStart={(e) => { setDragKey(f.key); e.dataTransfer.effectAllowed = "move"; }}
                  onDragEnd={() => { setDragKey(null); setDropKey(null); }}
                  onDragOver={(e) => { e.preventDefault(); setDropKey(f.key); }}
                  onDragLeave={() => setDropKey((k) => (k === f.key ? null : k))}
                  onDrop={(e) => { e.preventDefault(); dropOn(f.key); setDragKey(null); setDropKey(null); }}
                >
                  <div className="fw-field-head">
                    <Icon size={14} className="fw-field-icon" aria-hidden />
                    <strong>{f.label}{f.required ? <i className="req">*</i> : null}</strong>
                    <span className="p9a-row-actions" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="text-action" disabled={i === 0} onClick={() => move(f.key, -1)}>↑</button>
                      <button type="button" className="text-action" disabled={i === schema.fields.length - 1} onClick={() => move(f.key, 1)}>↓</button>
                      <button type="button" className="text-action" onClick={() => remove(f.key)}>删除</button>
                    </span>
                  </div>
                  {f.control === "note" ? (
                    <p className="fw-note-preview">{f.label}</p>
                  ) : (
                    <FormFieldControl
                      field={f}
                      value={demoPayload[f.key]}
                      payload={demoPayload}
                      editable
                      readonly={false}
                      onChange={(v) => setDemoPayload((p) => ({ ...p, [f.key]: v }))}
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
      <div className="fw-props">
        <span className="section-label">字段属性</span>
        {!sel ? (
          <div className="fw-empty fw-props-empty">
            <MousePointerClick size={20} aria-hidden />
            <p>选中画布字段以配置属性</p>
            <small>或从左侧控件库添加新字段</small>
          </div>
        ) : (
          <>
            <label className="form-field">
              <span>标题 *</span>
              <input value={sel.label} onChange={(e) => patchField(sel.key, { label: e.target.value })} />
              {errOf("label") ? <em className="ux-err">{errOf("label")}</em> : null}
            </label>
            <label className="form-field">
              <span>字段标识（自动生成，可改）</span>
              <input value={sel.key} onChange={(e) => patchField(sel.key, { key: e.target.value })} />
              {errOf("key") ? <em className="ux-err">{errOf("key")}</em> : null}
            </label>
            <label className="check-field">
              <input type="checkbox" checked={sel.required} onChange={(e) => patchField(sel.key, { required: e.target.checked })} />
              必填
            </label>
            {sel.control !== "note" ? (
              <label className="form-field">
                <span>占位提示</span>
                <input value={sel.placeholder ?? ""} onChange={(e) => patchField(sel.key, { placeholder: e.target.value || undefined })} />
              </label>
            ) : null}
            {sel.control === "radio" || sel.control === "multi" ? (
              <label className="form-field">
                <span>选项集（每行一个）</span>
                <textarea rows={3} value={(sel.options ?? []).join("\n")} onChange={(e) => patchField(sel.key, { options: e.target.value.split("\n") })} />
                {errOf("options") ? <em className="ux-err">{errOf("options")}</em> : null}
              </label>
            ) : null}
            {sel.control === "number" || sel.control === "money" ? (
              <div className="owner-line">
                <label className="form-field">
                  <span>最小值</span>
                  <input type="number" value={sel.min ?? ""} onChange={(e) => patchField(sel.key, { min: e.target.value === "" ? undefined : Number(e.target.value) })} />
                </label>
                <label className="form-field">
                  <span>最大值</span>
                  <input type="number" value={sel.max ?? ""} onChange={(e) => patchField(sel.key, { max: e.target.value === "" ? undefined : Number(e.target.value) })} />
                </label>
                {errOf("range") ? <em className="ux-err">{errOf("range")}</em> : null}
              </div>
            ) : null}
            <button type="button" className="secondary-action" onClick={() => setFieldErr(validateSchema(schema))}>
              校验表单
            </button>
            {Object.keys(fieldErr).length > 0 ? <p className="form-error" role="alert">{Object.values(fieldErr)[0]}</p> : null}
          </>
        )}
      </div>
    </div>
  );
}
