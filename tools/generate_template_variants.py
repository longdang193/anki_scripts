#!/usr/bin/env python3
"""
Generate template file variants by replacing field indices.

This script reads base template files (e.g., ex_1_front.html, ex_1_back.html)
and generates variants with different field indices (e.g., ex_2_front.html, ex_2_back.html).

Usage:
    python tools/generate_template_variants.py <base_index> <target_indices> [package]
    
Examples:
    # Generate ex_2 and ex_3 variants from ex_1
    python tools/generate_template_variants.py 1 2,3 speaking_a2
    
    # Generate ex_2 variant only
    python tools/generate_template_variants.py 1 2 speaking_a2
"""

import argparse
import re
import sys
from pathlib import Path


def replace_field_indices(content, old_index, new_index):
    """
    Replace field indices in template content.

    Replaces patterns like:
    - {{de_1}} → {{de_2}}
    - {{edit:en_1}} → {{edit:en_2}}
    - {{#de_1_wave}} → {{#de_2_wave}}
    - {{/en_1_audio}} → {{/en_2_audio}}
    - {{de_1_audio}} → {{de_2_audio}}
    - de_1, en_1, etc. in metadata comments
    """
    # Pattern to match field references: de_1, en_1, de_audio_1, etc.
    # Matches: field_name_index where index is the old_index
    pattern = rf'(\w+)_({old_index})(?=\b|}})'

    def replace_func(match):
        field_name = match.group(1)
        return f"{field_name}_{new_index}"

    # Replace field references where the index is in the middle (e.g., de_1_audio)
    content = re.sub(rf'(\w+)_({old_index})_(\w+)',
                     rf'\1_{new_index}_\3', content)

    # Replace field references where the index is at the end (e.g., de_audio_1)
    content = re.sub(rf'(\w+)_audio_({old_index})',
                     rf'\1_{new_index}_audio', content)
    content = re.sub(rf'(\w+)_wave_({old_index})',
                     rf'\1_{new_index}_wave', content)

    # Replace wave field references like de_1_wave → de_2_wave
    content = re.sub(rf'(\w+)_({old_index})_wave',
                     rf'\1_{new_index}_wave', content)

    # Replace in field references
    content = re.sub(pattern, replace_func, content)

    # Also replace in metadata comments (e.g., "name: ex_1_front" → "name: ex_2_front")
    content = re.sub(rf'ex_{old_index}_', f'ex_{new_index}_', content)
    content = re.sub(rf'ex_{old_index}\b', f'ex_{new_index}', content)

    return content


def update_metadata(content, old_index, new_index, template_type):
    """
    Update metadata comments in template files.

    Updates:
    - name: ex_1_front → ex_2_front
    - ankiFields: de_1, en_1 → de_2, en_2
    - inputs/outputs in comments
    """
    # Update name field (handles both "front" and "front_reversed" types)
    content = re.sub(
        rf'name:\s*ex_{old_index}_{re.escape(template_type)}',
        f'name: ex_{new_index}_{template_type}',
        content
    )

    # Update field lists in ankiFields, inputs, outputs
    field_patterns = [
        r'ankiFields:\s*',
        r'inputs:\s*',
        r'outputs:\s*'
    ]

    for pattern in field_patterns:
        # Find the section and replace field indices
        def replace_fields_in_section(match):
            section = match.group(0)
            # Replace all _1 with _2 in this section
            section = re.sub(rf'(\w+)_({old_index})\b',
                             rf'\1_{new_index}', section)
            return section

        content = re.sub(
            rf'({pattern}.*?)(?=\n\w+:|$)',
            replace_fields_in_section,
            content,
            flags=re.MULTILINE | re.DOTALL
        )

    return content


def generate_template_variant(base_path, old_index, new_index, template_type, output_dir):
    """
    Generate a template variant by replacing field indices.

    Args:
        base_path: Path to base template file (e.g., ex_1_front.html)
        old_index: Original field index (e.g., 1)
        new_index: New field index (e.g., 2)
        template_type: 'front' or 'back'
        output_dir: Directory to save the new template file
    """
    # Read base template
    if not base_path.exists():
        raise FileNotFoundError(f"Base template not found: {base_path}")

    with open(base_path, "r", encoding="utf-8") as f:
        content = f.read()

    # Replace field indices
    content = replace_field_indices(content, old_index, new_index)

    # Update metadata
    content = update_metadata(content, old_index, new_index, template_type)

    # Generate output filename (handles both "front" and "front_reversed" types)
    output_filename = f"ex_{new_index}_{template_type}.html"
    output_path = output_dir / output_filename

    # Write new template
    with open(output_path, "w", encoding="utf-8") as f:
        f.write(content)

    print(f"  Generated: {output_path}")
    return output_path


def main():
    parser = argparse.ArgumentParser(
        description="Generate template file variants by replacing field indices",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Generate ex_2 and ex_3 variants from ex_1
  python tools/generate_template_variants.py 1 2,3 speaking_a2
  
  # Generate ex_2 variant only
  python tools/generate_template_variants.py 1 2 speaking_a2
  
  # Generate ex_2, ex_3, ex_4 variants
  python tools/generate_template_variants.py 1 2,3,4 speaking_a2
        """
    )
    parser.add_argument(
        "base_index",
        type=int,
        help="Base template index (e.g., 1 for ex_1_front.html)"
    )
    parser.add_argument(
        "target_indices",
        help="Comma-separated list of target indices (e.g., '2,3' for ex_2 and ex_3)"
    )
    parser.add_argument(
        "package",
        nargs="?",
        default="speaking_a2",
        help="Package directory name (default: speaking_a2)"
    )

    args = parser.parse_args()

    # Parse target indices
    try:
        target_indices = [int(x.strip())
                          for x in args.target_indices.split(",")]
    except ValueError:
        print(
            f"[X] Error: Invalid target indices format: {args.target_indices}")
        print("    Expected comma-separated numbers, e.g., '2,3'")
        sys.exit(1)

    # Setup paths
    script_dir = Path(__file__).parent
    root = script_dir.parent
    package_dir = root / "note_types" / args.package

    if not package_dir.exists():
        print(f"[X] Error: Package directory not found: {package_dir}")
        sys.exit(1)

    base_front = package_dir / f"ex_{args.base_index}_front.html"
    base_back = package_dir / f"ex_{args.base_index}_back.html"
    base_front_reversed = package_dir / \
        f"ex_{args.base_index}_front_reversed.html"
    base_back_reversed = package_dir / \
        f"ex_{args.base_index}_back_reversed.html"

    if not base_front.exists():
        print(f"[X] Error: Base front template not found: {base_front}")
        sys.exit(1)
    if not base_back.exists():
        print(f"[X] Error: Base back template not found: {base_back}")
        sys.exit(1)

    # Check if reversed templates exist (optional)
    has_reversed = base_front_reversed.exists() and base_back_reversed.exists()

    print("=" * 60)
    print(f"Generating template variants")
    print(f"Base: ex_{args.base_index}_*.html")
    if has_reversed:
        print(f"  (including reversed variants)")
    print(
        f"Targets: {', '.join(f'ex_{idx}_*.html' for idx in target_indices)}")
    print(f"Package: {args.package}")
    print("=" * 60)
    print()

    # Generate variants
    generated_files = []
    for target_index in target_indices:
        if target_index == args.base_index:
            print(f"[SKIP] Skipping ex_{target_index} (same as base)")
            continue

        print(f"Generating ex_{target_index} variants...")
        try:
            front_path = generate_template_variant(
                base_front, args.base_index, target_index, "front", package_dir
            )
            back_path = generate_template_variant(
                base_back, args.base_index, target_index, "back", package_dir
            )
            generated_files.extend([front_path, back_path])

            # Generate reversed variants if they exist for base
            if has_reversed:
                front_reversed_path = generate_template_variant(
                    base_front_reversed, args.base_index, target_index, "front_reversed", package_dir
                )
                back_reversed_path = generate_template_variant(
                    base_back_reversed, args.base_index, target_index, "back_reversed", package_dir
                )
                generated_files.extend(
                    [front_reversed_path, back_reversed_path])
        except Exception as e:
            print(f"  [X] Error generating ex_{target_index}: {e}")
            continue

    print()
    print("=" * 60)
    if generated_files:
        print(f"[OK] Generated {len(generated_files)} template file(s):")
        for file in generated_files:
            print(f"  - {file.name}")
    else:
        print("[X] No files generated")
    print("=" * 60)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n\nOperation cancelled by user.")
        sys.exit(1)
    except Exception as e:
        print(f"\n[X] Error: {e}")
        sys.exit(1)
