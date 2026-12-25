import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Select, type SelectOption } from './Select';

const FRUIT_OPTIONS: SelectOption[] = [
  { value: 'apple', label: 'Apple' },
  { value: 'banana', label: 'Banana' },
  { value: 'cherry', label: 'Cherry' },
];

function renderFruit(initial = 'apple', onChange = vi.fn(), extra?: Partial<Parameters<typeof Select>[0]>) {
  const result = render(
    <div>
      <button type="button">Outside</button>
      <label htmlFor="fruit">Fruit</label>
      <Select id="fruit" value={initial} onChange={onChange} options={FRUIT_OPTIONS} {...extra} />
    </div>,
  );
  return { ...result, onChange };
}

describe('Select', () => {
  it('shows the selected option and lets people pick another one', async () => {
    const user = userEvent.setup();
    const { onChange } = renderFruit();

    const trigger = screen.getByRole('combobox', { name: 'Fruit' });
    expect(trigger).toHaveTextContent('Apple');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const listbox = screen.getByRole('listbox');
    expect(within(listbox).getAllByRole('option').map((option) => option.textContent?.trim())).toEqual([
      'Apple',
      'Banana',
      'Cherry',
    ]);
    expect(screen.getByRole('option', { name: 'Apple' })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('option', { name: 'Banana' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('banana');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('does not fire onChange when the same option is chosen', async () => {
    const user = userEvent.setup();
    const { onChange } = renderFruit();

    await user.click(screen.getByRole('combobox', { name: 'Fruit' }));
    await user.click(screen.getByRole('option', { name: 'Apple' }));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('supports keyboard opening, arrow navigation, Enter selection and Escape', async () => {
    const user = userEvent.setup();
    const { onChange } = renderFruit('apple');

    await user.tab();
    await user.tab();
    // Focus sequence: Outside button -> trigger (label is not focusable).
    expect(screen.getByRole('combobox', { name: 'Fruit' })).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: 'Banana' })).toHaveAttribute('data-highlighted', 'true');
    await user.keyboard('{Enter}');

    expect(onChange).toHaveBeenCalledWith('banana');
    expect(screen.getByRole('combobox', { name: 'Fruit' })).toHaveFocus();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Fruit' })).toHaveFocus();
  });

  it('skips disabled options and shows the placeholder in muted style', async () => {
    const user = userEvent.setup();
    const options: SelectOption[] = [
      { value: '', label: 'Select one', disabled: true },
      { value: 'a', label: 'Alpha' },
      { value: 'b', label: 'Beta' },
    ];
    const onChange = vi.fn();
    render(
      <>
        <label htmlFor="letter">Letter</label>
        <Select id="letter" value="" onChange={onChange} options={options} />
      </>,
    );

    const trigger = screen.getByRole('combobox', { name: 'Letter' });
    expect(trigger).toHaveTextContent('Select one');
    await user.click(trigger);
    expect(screen.getByRole('option', { name: 'Select one' })).toHaveAttribute('aria-disabled', 'true');

    await user.click(screen.getByRole('option', { name: 'Select one' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('filters long lists with the built-in search box', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const options: SelectOption[] = Array.from({ length: 12 }, (_, index) => ({
      value: `value-${index + 1}`,
      label: `Item ${index + 1}`,
    }));
    render(
      <>
        <label htmlFor="long">Long list</label>
        <Select id="long" value="value-1" onChange={onChange} options={options} />
      </>,
    );

    await user.click(screen.getByRole('combobox', { name: 'Long list' }));
    const search = screen.getByRole('textbox', { name: 'Search options' });
    expect(search).toHaveFocus();

    await user.type(search, 'item 12');
    expect(screen.getAllByRole('option').map((option) => option.textContent?.trim())).toEqual(['Item 12']);
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('value-12');

    await user.click(screen.getByRole('combobox', { name: 'Long list' }));
    await user.type(screen.getByRole('textbox', { name: 'Search options' }), 'nothing');
    expect(screen.getByText('No matches found')).toBeInTheDocument();
  });

  it('renders group headings and closes when clicking outside', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Outside</button>
        <label htmlFor="grouped">Grouped</label>
        <Select
          id="grouped"
          value="parent"
          onChange={vi.fn()}
          groups={[
            {
              label: 'Parents & children',
              options: [
                { value: 'parent', label: 'Parent of' },
                { value: 'son', label: 'Son of' },
              ],
            },
            {
              label: 'Spouse',
              options: [{ value: 'spouse', label: 'Spouse of' }],
            },
          ]}
        />
      </>,
    );

    await user.click(screen.getByRole('combobox', { name: 'Grouped' }));
    expect(screen.getByRole('group', { name: 'Parents & children' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Spouse' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('does not open while disabled', async () => {
    const user = userEvent.setup();
    renderFruit('apple', vi.fn(), { disabled: true });

    const trigger = screen.getByRole('combobox', { name: 'Fruit' });
    expect(trigger).toBeDisabled();
    await user.click(trigger);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
