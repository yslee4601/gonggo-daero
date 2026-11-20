import { describe, expect, it } from 'vitest';
import { renderLicenseReport } from './license-report.mjs';

function bom(components) {
  return { bomFormat: 'CycloneDX', components };
}
const mit = { name: 'example-library', version: '1.0.0', licenses: [{ license: { id: 'MIT' } }] };

describe('라이브러리 허가 조건 목록', () => {
  it('개발 도구와 하위 의존성의 버전·출처를 함께 남긴다', () => {
    const report = renderLicenseReport(bom([mit, { ...mit, name: 'nested-tool',
      properties: [{ name: 'cdx:npm:package:development', value: 'true' }],
      externalReferences: [{ type: 'distribution', url: 'https://registry.example.invalid/tool.tgz' }] }]));
    expect(report.count).toBe(2);
    expect(report.markdown).toContain('nested-tool | 1.0.0 | MIT | 개발 도구');
    expect(report.markdown).toContain('https://registry.example.invalid/tool.tgz');
  });
  it('허가 조건이 없으면 MIT로 추측하지 않고 확인 대상으로 남긴다', () => {
    const report = renderLicenseReport(bom([{ name: 'unknown', version: '1.0.0' }]));
    expect(report.unknown).toBe(1);
    expect(report.needsReview).toBe(1);
    expect(report.markdown).toContain('UNKNOWN');
  });
  it('복합 SPDX 표현식을 보존하고 사람 확인 대상으로 표시한다', () => {
    const report = renderLicenseReport(bom([{ ...mit,
      licenses: [{ expression: 'Apache-2.0 AND LGPL-3.0-or-later' }] }]));
    expect(report.unknown).toBe(0);
    expect(report.needsReview).toBe(1);
    expect(report.markdown).toContain('Apache-2.0 AND LGPL-3.0-or-later');
  });
  it('패키지 메타데이터가 보고서의 HTML이나 표 구조를 바꾸지 못한다', () => {
    const report = renderLicenseReport(bom([{ ...mit, name: '<script>\n|bad' }]));
    expect(report.markdown).not.toContain('<script>');
    expect(report.markdown).toContain('&lt;script&gt; \\|bad');
  });
  it('비어 있거나 잘못된 목록을 정상 보고서로 만들지 않는다', () => {
    expect(() => renderLicenseReport(bom([]))).toThrow();
    expect(() => renderLicenseReport({})).toThrow();
    expect(() => renderLicenseReport(bom([{ ...mit, version: undefined }]))).toThrow();
  });
});
