import { useState } from 'react'
import { format } from 'date-fns'
import { CalendarIcon, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

interface DatePickerProps {
  /** "yyyy-MM-dd" or '' — matches the string dates the forms already use */
  value?: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  /** show an ✕ to clear the value (for optional dates like expiry) */
  clearable?: boolean
  className?: string
}

/** The app-wide date field: shadcn Popover + Calendar, string in/out. */
export function DatePicker({
  value,
  onChange,
  placeholder = 'Pick a date',
  disabled,
  clearable,
  className
}: DatePickerProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  // parse at noon to dodge timezone off-by-one
  const date = value ? new Date(`${value}T12:00:00`) : undefined

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          className={cn(
            'h-9 w-full justify-start px-3 text-left font-normal',
            !value && 'text-muted-foreground',
            className
          )}
        >
          <CalendarIcon className="size-4 shrink-0 opacity-60" />
          <span className="flex-1 truncate">{date ? format(date, 'MMM d, yyyy') : placeholder}</span>
          {clearable && value && (
            <span
              role="button"
              aria-label="Clear date"
              tabIndex={-1}
              className="hover:bg-muted -mr-1 rounded p-0.5"
              onClick={(e) => {
                e.stopPropagation()
                onChange('')
              }}
            >
              <X className="size-3.5 opacity-60" />
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={date}
          defaultMonth={date}
          captionLayout="dropdown"
          startMonth={new Date(2020, 0)}
          endMonth={new Date(2035, 11)}
          onSelect={(d) => {
            if (d) onChange(format(d, 'yyyy-MM-dd'))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
