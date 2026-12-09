"""Read direct dependencies from manifest files.

Each parser returns (ecosystem, name) pairs. Names are normalized so that
counts from different manifests agree. The parsers use regular expressions so
that they run on Python 3.10 without third-party packages.
"""

import json
import re

_REQ = re.compile(r"^\s*([A-Za-z0-9][A-Za-z0-9._\-]*)")


def _py(name):
    return re.sub(r"[-_.]+", "-", name).lower()


def requirements(text):
    out = set()
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith(("#", "-", "git+", "http")):
            continue
        m = _REQ.match(line)
        if m:
            out.add(("pypi", _py(m.group(1))))
    return out


def _arrays(text, key):
    """Yield the body of each `key = [ ... ]` list. Strings, comments and nested brackets are handled."""
    for m in re.finditer(key + r"\s*=\s*\[", text):
        i, depth, quote = m.end(), 1, None
        while i < len(text) and depth:
            c = text[i]
            if quote:
                if c == "\\":
                    i += 1
                elif c == quote:
                    quote = None
            elif c in "\"'":
                quote = c
            elif c == "#":
                while i < len(text) and text[i] != "\n":
                    i += 1
            elif c == "[":
                depth += 1
            elif c == "]":
                depth -= 1
            i += 1
        yield text[m.end(): i - 1]


def _requirement_names(array_body):
    """Each string literal is one requirement, for example "pkg[extra]>=1; marker". Take its name."""
    out = set()
    for dq, sq in re.findall(r'"((?:[^"\\]|\\.)*)"|\'((?:[^\'\\]|\\.)*)\'', array_body):
        m = _REQ.match(dq or sq)
        if m:
            out.add(("pypi", _py(m.group(1))))
    return out


def pyproject(text):
    out = set()
    # PEP 621 / PEP 735: dependencies = [...], requires = [...], and the lists in
    # [project.optional-dependencies] and [dependency-groups].
    for key in (r"(?m)^\s*dependencies", r"(?m)^\s*requires"):
        for body in _arrays(text, key):
            out |= _requirement_names(body)
    for section in re.findall(r"(?ms)^\[(?:project\.optional-dependencies|dependency-groups)\](.*?)(?=^\[|\Z)", text):
        for body in _arrays(section, r"(?m)^\s*[\"']?[\w.\-]+[\"']?"):
            out |= _requirement_names(body)
    # Poetry: [tool.poetry.dependencies] name = "version"
    for section in re.findall(r"(?ms)^\[tool\.poetry\.(?:group\.\w+\.)?dependencies\](.*?)(?=^\[|\Z)", text):
        for n in re.findall(r"(?m)^\s*([A-Za-z0-9][A-Za-z0-9._\-]*)\s*=", section):
            if n.lower() != "python":
                out.add(("pypi", _py(n)))
    return out


def setup_py(text):
    out = set()
    for key in ("install_requires", "setup_requires", "tests_require"):
        for body in _arrays(text, key):
            out |= _requirement_names(body)
    return out


def setup_cfg(text):
    out = set()
    m = re.search(r"(?ms)^install_requires\s*=\s*\n(.*?)(?=^\S|\Z)", text)
    if m:
        out |= requirements(m.group(1))
    return out


def environment_yml(text):
    out, in_pip = set(), False
    for line in text.splitlines():
        if re.match(r"^\S", line):
            in_pip = False
        m = re.match(r"^(\s*)-\s+pip\s*:\s*$", line)
        if m:
            in_pip = True
            continue
        m = re.match(r"^\s*-\s+([A-Za-z0-9][A-Za-z0-9._\-]*)", line)
        if not m:
            continue
        name = m.group(1)
        if name.lower() in ("conda-forge", "defaults", "nodefaults", "bioconda"):
            continue
        if in_pip and re.match(r"^\s{4,}-", line):
            out.add(("pypi", _py(name)))
        else:
            out.add(("conda", _py(name)))
    return out


def package_json(text):
    try:
        data = json.loads(text)
    except ValueError:
        return set()
    out = set()
    for key in ("dependencies", "devDependencies", "peerDependencies"):
        for name in (data.get(key) or {}):
            out.add(("npm", name.lower()))
    return out


def cmake(text):
    out = set()
    text = re.sub(r"#\[(=*)\[.*?\]\1\]", "", text, flags=re.S)  # bracket comments
    text = re.sub(r"(?m)#.*$", "", text)  # line comments
    for name in re.findall(r"(?i)find_package\s*\(\s*([A-Za-z0-9_\-]+)", text):
        out.add(("cmake", name.lower()))
    for name in re.findall(r"(?i)FetchContent_Declare\s*\(\s*([A-Za-z0-9_\-]+)", text):
        out.add(("cmake", name.lower()))
    return out


def cargo(text):
    out = set()
    for section in re.findall(r"(?ms)^\[(?:dev-|build-)?dependencies\](.*?)(?=^\[|\Z)", text):
        for n in re.findall(r"(?m)^\s*([A-Za-z0-9_\-]+)\s*=", section):
            out.add(("cargo", n.lower()))
    return out


def go_mod(text):
    out = set()
    for block in re.findall(r"(?s)require\s*\((.*?)\)", text):
        for n in re.findall(r"(?m)^\s*(\S+)\s+v", block):
            out.add(("golang", n))
    for n in re.findall(r"(?m)^require\s+(\S+)\s+v", text):
        out.add(("golang", n))
    return out


def pom_xml(text):
    out = set()
    for g, a in re.findall(r"<dependency>\s*<groupId>([^<]+)</groupId>\s*<artifactId>([^<]+)</artifactId>", text):
        out.add(("maven", f"{g.strip()}:{a.strip()}"))
    return out


def project_toml(text):
    out = set()
    for section in re.findall(r"(?ms)^\[deps\](.*?)(?=^\[|\Z)", text):
        for n in re.findall(r"(?m)^\s*([A-Za-z0-9_]+)\s*=", section):
            out.add(("julia", n))
    return out


def r_description(text):
    out = set()
    for field in ("Imports", "Depends", "LinkingTo"):
        m = re.search(rf"(?ms)^{field}:\s*(.*?)(?=^\S|\Z)", text)
        if m:
            for n in re.findall(r"([A-Za-z][A-Za-z0-9.]*)", re.sub(r"\(.*?\)", "", m.group(1))):
                if n != "R":
                    out.add(("cran", n))
    return out


def csproj(text):
    return {("nuget", n.lower()) for n in re.findall(r'PackageReference\s+Include="([^"]+)"', text)}


PARSERS = {
    "requirements.txt": requirements,
    "pyproject.toml": pyproject,
    "setup.py": setup_py,
    "setup.cfg": setup_cfg,
    "environment.yml": environment_yml,
    "environment.yaml": environment_yml,
    "package.json": package_json,
    "CMakeLists.txt": cmake,
    "Cargo.toml": cargo,
    "go.mod": go_mod,
    "pom.xml": pom_xml,
    "Project.toml": project_toml,
    "DESCRIPTION": r_description,
}


def parser_for(filename):
    if filename.endswith(".csproj"):
        return csproj
    return PARSERS.get(filename)
