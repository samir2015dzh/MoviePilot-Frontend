export const responsiveInputComponentNames = [
  'VAutocomplete',
  'VCheckbox',
  'VCombobox',
  'VFileInput',
  'VRadioGroup',
  'VSelect',
  'VSwitch',
  'VTextarea',
  'VTextField',
] as const

export type ResponsiveInputComponentName = (typeof responsiveInputComponentNames)[number]
