"use client";

import * as React from "react";
import { Check, ChevronsUpDown, UserPlus, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import api from "@/lib/api";

interface Customer {
  id: string;
  name: string | null;
  email: string | null;
  unpaidCount?: number;
  linkedClients?: unknown[];
}

interface CustomerSearchProps {
  onSelect: (customer: Customer | null, isNew: boolean, name?: string) => void;
  defaultValue?: string;
  placeholder?: string;
}

export function CustomerSearch({ onSelect, defaultValue, placeholder }: CustomerSearchProps) {
  const [open, setOpen] = React.useState(false);
  const [value, setValue] = React.useState(defaultValue || "");
  const [customers, setCustomers] = React.useState<Customer[]>([]);
  const [searchValue, setSearchValue] = React.useState("");
  const [newCustomerName, setNewCustomerName] = React.useState<string | null>(null);

  React.useEffect(() => {
    let ignore = false;
    api
      .get("/admin/customers?limit=1000&sortBy=name")
      .then((res) => {
        if (!ignore && res.data.success) setCustomers(res.data.obj);
      })
      .catch((error) => console.error("Failed to fetch customers", error));
    return () => {
      ignore = true;
    };
  }, []);

  const selectedCustomer = customers.find((c) => c.id === value);
  const displayValue = selectedCustomer 
    ? (selectedCustomer.name || selectedCustomer.email) 
    : newCustomerName;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal"
        >
          {displayValue ? (
            <div className="flex min-w-0 items-center gap-2">
              <User className="h-4 w-4 text-muted-foreground" />
              <span className="truncate">{displayValue}</span>
            </div>
          ) : (
            <span className="text-muted-foreground">{placeholder || "Choose a customer"}</span>
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput 
            placeholder="Search name or email"
            value={searchValue}
            onValueChange={setSearchValue}
          />
          <CommandList>
            <CommandEmpty className="py-2 px-4">
              <Button
                type="button"
                variant="ghost"
                className="h-9 w-full justify-start gap-2 px-2 text-brand hover:bg-brand-soft hover:text-brand"
                onClick={() => {
                  setNewCustomerName(searchValue);
                  setValue("");
                  onSelect(null, true, searchValue);
                  setOpen(false);
                }}
              >
                <UserPlus className="h-4 w-4" />
                <span className="truncate">Add new customer “{searchValue}”</span>
              </Button>
            </CommandEmpty>
            <CommandGroup>
              {customers
                .filter(c => 
                  (c.name?.toLowerCase().includes(searchValue.toLowerCase())) || 
                  (c.email?.toLowerCase().includes(searchValue.toLowerCase()))
                )
                .slice(0, 10) // Show top 10 matches
                .map((customer) => (
                <CommandItem
                  key={customer.id}
                  value={customer.id}
                  onSelect={(currentValue) => {
                    setValue(currentValue === value ? "" : currentValue);
                    setNewCustomerName(null);
                    onSelect(customer, false);
                    setOpen(false);
                  }}
                  className="flex items-center justify-between"
                >
                  <div className="flex flex-col">
                    <span className="font-medium">{customer.name || "Unnamed"}</span>
                    <span className="text-xs text-muted-foreground">{customer.email || "No email"}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {customer.unpaidCount ? (
                      <span className="rounded-md bg-bad/12 px-1.5 py-0.5 text-[11px] font-medium text-bad">
                        {customer.unpaidCount} unpaid
                      </span>
                    ) : null}
                    {customer.linkedClients && customer.linkedClients.length > 0 && (
                      <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {customer.linkedClients.length} {customer.linkedClients.length === 1 ? 'client' : 'clients'}
                      </span>
                    )}
                    <Check
                      className={cn(
                        "h-4 w-4",
                        value === customer.id ? "opacity-100" : "opacity-0"
                      )}
                    />
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
            {searchValue && !customers.some(c => c.name === searchValue || c.email === searchValue) && (
               <CommandGroup heading="New customer">
                 <CommandItem
                   onSelect={() => {
                     setNewCustomerName(searchValue);
                     setValue("");
                     onSelect(null, true, searchValue);
                     setOpen(false);
                   }}
                   className="text-brand data-[selected=true]:text-brand"
                 >
                   <UserPlus className="mr-2 h-4 w-4 text-brand" />
                   Add new customer “{searchValue}”
                 </CommandItem>
               </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
