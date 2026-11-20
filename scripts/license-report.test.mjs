import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { renderLicenseReport, withDeclaredLicenses } from './license-report.mjs';

function bom(components) {
  return { bomFormat: 'CycloneDX', components };
}
const mit = { name: 'example-library', version: '1.0.0', licenses: [{ license: { id: 'MIT' } }] };
const tempRoots = [];
afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    const actual = realpathSync(root);
    if (dirname(actual) !== realpathSync(tmpdir()) || !basename(actual).startsWith('gonggo-license-test-')) {
      throw new Error('Unexpected temporary test directory; cleanup refused.');
    }
    rmSync(actual, { recursive: true, force: true });
  }
});
function installed(manifests) {
  const root = mkdtempSync(join(tmpdir(), 'gonggo-license-test-'));
  tempRoots.push(root);
  const packages = {};
  for (const [location, manifest] of Object.entries(manifests)) {
    mkdirSync(join(root, location), { recursive: true });
    writeFileSync(join(root, location, 'package.json'), JSON.stringify(manifest));
    packages[location] = { version: manifest.version };
  }
  writeFileSync(join(root, 'package-lock.json'), JSON.stringify({ packages }));
  return root;
}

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
  it('설치 manifest의 WITH 예외를 Markdown과 SBOM 모두에 복원한다', () => {
    const root = installed({ 'node_modules/example-library': {
      name: mit.name, version: mit.version, license: 'Apache-2.0 WITH LLVM-exception',
    } });
    const truncated = bom([{ ...mit, licenses: [{ license: { id: 'Apache-2.0' } }] }]);
    const corrected = withDeclaredLicenses(truncated, root);
    expect(corrected.components[0].licenses).toEqual([{ license: { name: 'Apache-2.0 WITH LLVM-exception' } }]);
    expect(renderLicenseReport(corrected).markdown).toContain('Apache-2.0 WITH LLVM-exception');
    expect(renderLicenseReport(corrected).needsReview).toBe(1);
  });
  it('설치 manifest에 라이선스가 없으면 SBOM 값으로 추측하지 않는다', () => {
    const root = installed({ 'node_modules/example-library': { name: mit.name, version: mit.version } });
    expect(renderLicenseReport(withDeclaredLicenses(bom([mit]), root)).unknown).toBe(1);
  });
  it('중첩 설치된 서로 다른 버전의 라이선스를 구분한다', () => {
    const root = installed({
      'node_modules/example-library': { name: mit.name, version: '1.0.0', license: 'MIT' },
      'node_modules/parent/node_modules/example-library': { name: mit.name, version: '2.0.0', license: 'ISC' },
    });
    const corrected = withDeclaredLicenses(bom([mit, { ...mit, version: '2.0.0' }]), root);
    expect(corrected.components[1].licenses).toEqual([{ license: { name: 'ISC' } }]);
  });
  it('설치 원본이 없거나 같은 버전의 선언이 다르면 실패한다', () => {
    const root = installed({
      'node_modules/example-library': { name: mit.name, version: mit.version, license: 'MIT' },
      'node_modules/parent/node_modules/example-library': { name: mit.name, version: mit.version, license: 'ISC' },
    });
    expect(() => withDeclaredLicenses(bom([mit]), root)).toThrow('서로 다릅니다');
    expect(() => withDeclaredLicenses(bom([mit]), installed({}))).toThrow('설치 원본');
  });
  it('UNKNOWN 선언은 라이선스 정보 누락으로 집계한다', () => {
    const root = installed({ 'node_modules/example-library': {
      name: mit.name, version: mit.version, license: 'UNKNOWN',
    } });
    const corrected = withDeclaredLicenses(bom([mit]), root);
    expect(corrected.components[0].licenses).toEqual([]);
    expect(renderLicenseReport(corrected).unknown).toBe(1);
  });
  it('구형 라이선스 배열의 선택 관계를 OR 표현식으로 보존한다', () => {
    const root = installed({ 'node_modules/example-library': {
      name: mit.name, version: mit.version,
      licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }],
    } });
    const corrected = withDeclaredLicenses(bom([mit]), root);
    expect(corrected.components[0].licenses).toEqual([{ expression: '(MIT OR Apache-2.0)' }]);
    expect(renderLicenseReport(corrected).markdown).toContain('(MIT OR Apache-2.0)');
    expect(renderLicenseReport(corrected).needsReview).toBe(1);
  });
  it('구형 배열에 라이선스 하나만 있으면 단일 선언을 유지한다', () => {
    const root = installed({ 'node_modules/example-library': {
      name: mit.name, version: mit.version, licenses: [{ type: 'MIT' }],
    } });
    const corrected = withDeclaredLicenses(bom([mit]), root);
    expect(corrected.components[0].licenses).toEqual([{ license: { id: 'MIT' } }]);
    expect(renderLicenseReport(corrected).needsReview).toBe(0);
  });
  it('구형 licenses가 객체 하나여도 선언을 보존한다', () => {
    const root = installed({ 'node_modules/example-library': {
      name: mit.name, version: mit.version,
      licenses: { type: 'Apache-2.0 WITH LLVM-exception', url: 'https://example.invalid/license' },
    } });
    const corrected = withDeclaredLicenses(bom([mit]), root);
    expect(corrected.components[0].licenses).toEqual([
      { license: { name: 'Apache-2.0 WITH LLVM-exception' } },
    ]);
    const report = renderLicenseReport(corrected);
    expect(report.unknown).toBe(0);
    expect(report.needsReview).toBe(1);
    expect(report.markdown).toContain('Apache-2.0 WITH LLVM-exception');
  });
  it('구형 배열 안의 UNKNOWN을 유효한 대안으로 취급하지 않는다', () => {
    const root = installed({ 'node_modules/example-library': {
      name: mit.name, version: mit.version, licenses: [{ type: 'MIT' }, { type: ' unknown ' }],
    } });
    expect(renderLicenseReport(withDeclaredLicenses(bom([mit]), root)).unknown).toBe(1);
  });
  it('사용자 정의 라이선스 대안을 잘못된 SPDX 표현식으로 내보내지 않는다', () => {
    const root = installed({ 'node_modules/example-library': {
      name: mit.name, version: mit.version, licenses: [{ type: 'Custom License' }, { type: 'MIT' }],
    } });
    const corrected = withDeclaredLicenses(bom([mit]), root);
    expect(corrected.components[0].licenses).toEqual([{ license: { name: '(Custom License OR MIT)' } }]);
    expect(renderLicenseReport(corrected).markdown).toContain('(Custom License OR MIT)');
    expect(renderLicenseReport(corrected).needsReview).toBe(1);
  });
  it('잘못된 WITH 예외는 이름으로 보존하고 사람 확인 대상으로 남긴다', () => {
    const root = installed({ 'node_modules/example-library': {
      name: mit.name, version: mit.version, license: 'Apache-2.0 WITH Not-A-Real-Exception',
    } });
    const corrected = withDeclaredLicenses(bom([mit]), root);
    expect(corrected.components[0].licenses).toEqual([
      { license: { name: 'Apache-2.0 WITH Not-A-Real-Exception' } },
    ]);
    expect(renderLicenseReport(corrected).needsReview).toBe(1);
  });
  it('AND라는 단어가 들어간 사용자 정의 이름도 SPDX로 추측하지 않는다', () => {
    const root = installed({ 'node_modules/example-library': {
      name: mit.name, version: mit.version, license: 'Custom AND Terms',
    } });
    expect(withDeclaredLicenses(bom([mit]), root).components[0].licenses)
      .toEqual([{ license: { name: 'Custom AND Terms' } }]);
  });
});
