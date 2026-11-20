import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import parseSpdx from 'spdx-expression-parse';

const permissive = new Set([
  'MIT', 'Apache-2.0', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD',
  'CC0-1.0', 'BlueOak-1.0.0', 'Python-2.0',
]);

function cell(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ');
}

function isSpdx(declaration) {
  try {
    parseSpdx(declaration);
    return true;
  } catch {
    return false;
  }
}

// npm's CycloneDX conversion can drop standalone SPDX WITH exceptions.
// Read the original declarations instead of trying to reconstruct the lost text.
export function withDeclaredLicenses(sbom, root = process.cwd()) {
  const project = realpathSync(root);
  const lock = JSON.parse(readFileSync(resolve(project, 'package-lock.json'), 'utf8'));
  if (!lock.packages || !Array.isArray(sbom?.components)) {
    throw new Error('설치 패키지와 SBOM을 대조할 수 없습니다.');
  }
  const declarations = new Map();
  for (const location of Object.keys(lock.packages)) {
    if (!location.startsWith('node_modules/')) continue;
    const manifestPath = resolve(project, location, 'package.json');
    const local = relative(project, manifestPath);
    if (isAbsolute(local) || local === '..' || local.startsWith('..' + sep)) {
      throw new Error('저장소 밖의 패키지 경로는 읽지 않습니다.');
    }
    if (!existsSync(manifestPath)) continue; // Optional packages for another OS.
    const actual = relative(project, realpathSync(manifestPath));
    if (isAbsolute(actual) || actual === '..' || actual.startsWith('..' + sep)) {
      throw new Error('저장소 밖을 가리키는 패키지는 읽지 않습니다.');
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const raw = manifest.license != null ? [manifest.license] : manifest.licenses ?? [];
    const declared = raw.map(value => typeof value === 'string' ? value : value?.type)
      .filter(value => typeof value === 'string' && value.trim()).map(value => value.trim());
    const licenses = declared.some(value => value.toUpperCase() === 'UNKNOWN') ? [] : declared;
    const key = JSON.stringify([manifest.name, manifest.version]);
    if (declarations.has(key) && JSON.stringify(declarations.get(key)) !== JSON.stringify(licenses)) {
      throw new Error(`같은 패키지 버전의 허가 조건 선언이 서로 다릅니다: ${manifest.name}`);
    }
    declarations.set(key, licenses);
  }
  return { ...sbom, components: sbom.components.map(component => {
    const key = JSON.stringify([component.name, component.version]);
    if (!declarations.has(key)) {
      throw new Error(`설치 원본을 확인하지 못한 패키지: ${component.name}@${component.version}`);
    }
    const choices = declarations.get(key);
    if (choices.length > 1) {
      const alternatives = choices.map(declaration => /\b(?:AND|OR)\b/.test(declaration)
        ? `(${declaration})` : declaration).join(' OR ');
      const declaration = `(${alternatives})`;
      const license = choices.every(isSpdx) ? { expression: declaration } : { license: { name: declaration } };
      return { ...component, licenses: [license] };
    }
    return { ...component, licenses: choices.map(declaration => {
      if (/\b(?:AND|OR|WITH)\b/.test(declaration) && isSpdx(declaration)) return { expression: declaration };
      const knownId = isSpdx(declaration) && component.licenses?.some(item => item.license?.id === declaration);
      return { license: knownId ? { id: declaration } : { name: declaration } };
    }) };
  }) };
}

export function renderLicenseReport(sbom) {
  if (sbom?.bomFormat !== 'CycloneDX' || !Array.isArray(sbom.components) || !sbom.components.length) {
    throw new Error('유효한 CycloneDX 의존성 목록이 없습니다.');
  }
  let unknown = 0;
  let needsReview = 0;
  const rows = [...sbom.components].sort((a, b) =>
    String(a.name).localeCompare(String(b.name)) || String(a.version).localeCompare(String(b.version)))
    .map(component => {
      if (typeof component.name !== 'string' || !component.name ||
          typeof component.version !== 'string' || !component.version) {
        throw new Error('패키지 이름이나 버전이 빠진 의존성이 있습니다.');
      }
      const licenses = (component.licenses ?? []).map(item =>
        item.expression ?? item.license?.id ?? item.license?.name)
        .filter(value => typeof value === 'string' && value.trim()).map(value => value.trim());
      const isUnknown = licenses.length === 0;
      const review = isUnknown || licenses.some(license => !permissive.has(license));
      if (isUnknown) unknown++;
      if (review) needsReview++;
      const development = component.properties?.some(property =>
        property.name === 'cdx:npm:package:development' && property.value === 'true');
      const source = component.externalReferences?.find(reference => reference.type === 'vcs')?.url
        ?? component.externalReferences?.find(reference => reference.type === 'distribution')?.url
        ?? component.purl ?? '출처 정보 없음';
      return [component.name, component.version, licenses.join(' ; ') || 'UNKNOWN',
        development ? '개발 도구' : '앱 의존성', review ? '사람 확인 필요' : '기본 목록에 포함', source]
        .map(cell).join(' | ');
    });
  const markdown = [
    '# 라이브러리 허가 조건 목록', '',
    `패키지 ${rows.length}개 · 허가 조건 정보 없음 ${unknown}개 · 사람 확인 필요 ${needsReview}개`, '',
    'npm이 읽은 설치 패키지의 선언 정보입니다. 직접·하위 의존성과 개발 도구를 함께 담습니다.',
    '복합 SPDX 조건이나 기본 목록 밖의 허가 조건은 사람이 원문을 확인합니다. 이 표는 사용 승인이 아닙니다.', '',
    '| 패키지 | 버전 | 허가 조건 | 용도 | 확인 | 출처 |',
    '|---|---|---|---|---|---|', ...rows.map(row => `| ${row} |`), '',
  ].join('\n');
  return { markdown, count: rows.length, unknown, needsReview };
}

function main() {
  if (!process.env.npm_execpath) throw new Error('npm run licenses:report로 실행하세요.');
  // Read the installed dependency tree; optional packages for other OSes are not installed.
  const result = spawnSync(process.execPath, [process.env.npm_execpath, 'sbom',
    '--sbom-format=cyclonedx', '--include=dev', '--include=optional'], {
    encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`npm SBOM 생성 실패: ${result.stderr || result.error?.message || result.status}`);
  }
  const sbom = withDeclaredLicenses(JSON.parse(result.stdout));
  const report = renderLicenseReport(sbom);
  mkdirSync('artifacts', { recursive: true });
  writeFileSync('artifacts/licenses.cdx.json', JSON.stringify(sbom, null, 2) + '\n');
  writeFileSync('artifacts/licenses.md', report.markdown);
  console.log(`허가 조건 목록: ${report.count}개, 사람 확인 필요: ${report.needsReview}개`);
  if (report.unknown > 0) {
    console.error(`허가 조건을 알 수 없는 패키지가 ${report.unknown}개 있습니다. artifacts/licenses.md를 확인하세요.`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main();
