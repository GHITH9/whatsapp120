import React, { useEffect, useState } from 'react';
import { Check, Copy, FileCode2 } from 'lucide-react';
import { voipApi } from '../lib/voipApi';
import type { BlueprintFile } from '../types/voip';

export default function ExpoCodeExplorer() {
  const [files, setFiles] = useState<BlueprintFile[]>([]);
  const [selectedId, setSelectedId] = useState<string>('mobile/src/screens/NumberPickerScreen.tsx');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    voipApi
      .getBlueprintFiles()
      .then((res) => {
        setFiles(res.files);
        if (res.files.length > 0 && !res.files.some((f) => f.id === selectedId)) {
          setSelectedId(res.files[0].id);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const activeFile = files.find((f) => f.id === selectedId) || files[0];

  const handleCopy = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            أكواد تطبيق الموبايل React Native (Expo) والخادم Node.js
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            تصفح وانسخ جميع ملفات المشروع الجاهزة للإنتاج · مفاتيح Twilio محمية على الخادم فقط
          </p>
        </div>

        {activeFile && (
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'تم نسخ الملف' : `نسخ ${activeFile.label}`}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
        {/* File Tree */}
        <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-l border-slate-200 p-3 bg-slate-50/70 space-y-1">
          {loading ? (
            <div className="p-3 text-xs text-slate-500">جاري تحميل ملفات المشروع...</div>
          ) : (
            files.map((file) => {
              const active = file.id === activeFile?.id;
              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => setSelectedId(file.id)}
                  className={`w-full text-right px-3 py-2.5 rounded-xl transition-colors flex items-center gap-2.5 cursor-pointer ${
                    active
                      ? 'bg-white border border-slate-200 text-emerald-700 font-bold'
                      : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                  }`}
                >
                  <FileCode2 className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <p dir="ltr" className="font-mono text-xs truncate text-left">
                      {file.label}
                    </p>
                    <p dir="ltr" className="text-[11px] text-slate-400 truncate text-left">
                      {file.relPath}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Code Viewer */}
        <div dir="ltr" className="lg:col-span-9 bg-slate-950 text-slate-100 overflow-auto max-h-[640px] text-left">
          {activeFile && (
            <div className="p-5">
              <div className="pb-3 mb-4 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
                <span className="font-mono">{activeFile.relPath}</span>
                <span className="tabular-nums">
                  {activeFile.content.split('\n').length} lines
                </span>
              </div>
              <pre className="font-mono text-xs leading-6 text-slate-200 whitespace-pre overflow-x-auto">
                <code>{activeFile.content}</code>
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
